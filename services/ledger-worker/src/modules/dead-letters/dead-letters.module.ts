import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@payops/common';
import { DeadLettersConsumer } from './dead-letters.consumer';
import { DeadLettersController } from './dead-letters.controller';
import { DeadLettersService } from './dead-letters.service';
import { FailedMessageEntity } from './entities';

/**
 * Dead letters: DeadLettersConsumer moves DLQ messages into failed_messages; the controller
 * lets operations staff list, inspect and requeue them. RabbitmqService comes from the global
 * RabbitmqModule.
 */
@Module({
  imports: [TypeOrmModule.forFeature([FailedMessageEntity])],
  controllers: [DeadLettersController],
  providers: [DeadLettersConsumer, DeadLettersService],
})
export class DeadLettersModule {}
