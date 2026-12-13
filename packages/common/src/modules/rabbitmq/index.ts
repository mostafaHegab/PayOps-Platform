export * from './rabbitmq.module';
export { RabbitmqService } from './rabbitmq.service';
export type {
  ConsumeOptions,
  ConsumedMessage,
  MessageHandler,
  PublishOptions,
  RabbitmqExchange,
  RabbitmqModuleOptions,
  RabbitmqQueue,
  RabbitmqQueueBinding,
} from './rabbitmq.interfaces';
