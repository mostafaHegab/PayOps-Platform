import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { DeadLettersService } from './dead-letters.service';
import {
  ApiDeadLettersControllerDocs,
  ApiGetDeadLetterDocs,
  ApiGetDeadLetterStatsDocs,
  ApiListDeadLettersDocs,
  ApiRequeueDeadLetterDocs,
} from './docs';
import {
  DeadLetterFiltersDto,
  DeadLetterStatsDto,
  FailedMessageDetailDto,
  ListDeadLettersQueryDto,
  ListDeadLettersResponseDto,
  RequeueDeadLetterResponseDto,
} from './dto';

// For operations staff, served on the ops host by the Ingress. NO AUTHENTICATION YET: anyone
// who can reach the ops host can read message bodies and requeue them.
@ApiDeadLettersControllerDocs()
@Controller('dead-letters')
export class DeadLettersController {
  constructor(private readonly deadLetters: DeadLettersService) {}

  @Get()
  @ApiListDeadLettersDocs()
  list(@Query() query: ListDeadLettersQueryDto): Promise<ListDeadLettersResponseDto> {
    return this.deadLetters.list(query);
  }

  // Before ':id': Nest matches routes in order, and would take "stats" for an id.
  @Get('stats')
  @ApiGetDeadLetterStatsDocs()
  stats(@Query() filters: DeadLetterFiltersDto): Promise<DeadLetterStatsDto> {
    return this.deadLetters.stats(filters);
  }

  @Get(':id')
  @ApiGetDeadLetterDocs()
  get(@Param('id', ParseUUIDPipe) id: string): Promise<FailedMessageDetailDto> {
    return this.deadLetters.findById(id);
  }

  @Post(':id/requeue')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiRequeueDeadLetterDocs()
  requeue(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<RequeueDeadLetterResponseDto> {
    // pino-http sets req.id to x-correlation-id (or a new UUID); narrow its wide type.
    return this.deadLetters.requeue(id, typeof req.id === 'string' ? req.id : 'unknown');
  }
}
