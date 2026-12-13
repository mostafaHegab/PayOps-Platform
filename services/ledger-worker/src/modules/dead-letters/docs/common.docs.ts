import { ApiTags } from '@nestjs/swagger';

export const ApiDeadLettersControllerDocs = (): ClassDecorator => ApiTags('dead-letters');
