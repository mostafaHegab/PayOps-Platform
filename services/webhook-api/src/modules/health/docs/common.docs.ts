import { ApiTags } from '@nestjs/swagger';

export const ApiHealthControllerDocs = (): ClassDecorator => ApiTags('health');
