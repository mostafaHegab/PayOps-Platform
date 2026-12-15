import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { EnvironmentVariables } from '../../../config/env.validation';
import { SIGNATURE_HEADER, verifySignature } from './webhook-signature';

/**
 * Rejects webhook requests not signed per docs/adr/0001-webhook-signature-scheme.md.
 *
 * WEBHOOK_SIGNATURE_CHECK_DISABLED=true skips the check entirely; env validation refuses it
 * unless APP_ENV is `local`.
 *
 * Guards run before pipes, so an unsigned request gets 401 before its body is validated
 * (400) or used. Express has already parsed the JSON by then; that's unavoidable.
 */
@Injectable()
export class WebhookSignatureGuard implements CanActivate {
  private readonly logger = new Logger(WebhookSignatureGuard.name);
  private readonly secrets: readonly string[];
  /** WEBHOOK_SIGNATURE_CHECK_DISABLED; env validation allows it only with APP_ENV=local. */
  private readonly checkDisabled: boolean;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    // Current secret first: it's the one that matches in the normal case. The previous one
    // is only set during a rotation (ADR 0001, Consequences).
    const current = config.get('WEBHOOK_SIGNING_SECRET', { infer: true });
    const previous = config.get('WEBHOOK_SIGNING_SECRET_PREVIOUS', { infer: true });
    this.secrets = previous ? [current, previous] : [current];

    this.checkDisabled = config.get('WEBHOOK_SIGNATURE_CHECK_DISABLED', { infer: true });
    if (this.checkDisabled) {
      // Logged once at startup (the guard is created when the module initialises).
      this.logger.warn(
        'WEBHOOK SIGNATURE CHECK DISABLED (WEBHOOK_SIGNATURE_CHECK_DISABLED=true): unsigned webhooks are accepted. Local testing only.',
      );
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    if (this.checkDisabled) {
      // Warn on every request so a bypass left on can't go unnoticed in the logs. The body
      // still goes through ValidationPipe, so a malformed one still gets 400.
      this.logger.warn(
        { provider: req.params['provider'] },
        'webhook signature check skipped (WEBHOOK_SIGNATURE_CHECK_DISABLED=true)',
      );
      return true;
    }

    const header = req.headers[SIGNATURE_HEADER];

    // Two X-Payment-Signature headers arrive joined as "a, b" (or, for some headers, as an
    // array). Either way it fails the 64-hex-char check; the array case is handled here.
    const result = Array.isArray(header)
      ? ({ ok: false, reason: 'malformed_header' } as const)
      : verifySignature({ header, body: req.body, secrets: this.secrets });

    if (!result.ok) {
      // The reason is logged, never returned: telling the caller *why* would help an
      // attacker probe the scheme. Never log the header or body (signatures, PII).
      this.logger.warn(
        { reason: result.reason, provider: req.params['provider'] },
        'webhook signature rejected',
      );
      throw new UnauthorizedException('Invalid webhook signature');
    }
    return true;
  }
}
