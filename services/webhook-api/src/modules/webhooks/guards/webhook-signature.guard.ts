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
 * Guards run before pipes, so an unsigned request gets 401 before its body is validated
 * (400) or used. Express has already parsed the JSON by then; that's unavoidable.
 */
@Injectable()
export class WebhookSignatureGuard implements CanActivate {
  private readonly logger = new Logger(WebhookSignatureGuard.name);
  private readonly secrets: readonly string[];

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    // Current secret first: it's the one that matches in the normal case. The previous one
    // is only set during a rotation (ADR 0001, Consequences).
    const current = config.get('WEBHOOK_SIGNING_SECRET', { infer: true });
    const previous = config.get('WEBHOOK_SIGNING_SECRET_PREVIOUS', { infer: true });
    this.secrets = previous ? [current, previous] : [current];
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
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
