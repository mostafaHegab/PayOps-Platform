import { ApiTags } from '@nestjs/swagger';

export const ApiLedgerControllerDocs = (): ClassDecorator => ApiTags('ledger');
