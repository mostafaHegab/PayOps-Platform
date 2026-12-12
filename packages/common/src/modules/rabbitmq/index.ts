export * from './rabbitmq.module';
export { RabbitmqService } from './rabbitmq.service';
export type {
  ConsumedMessage,
  MessageHandler,
  PublishOptions,
  RabbitmqExchange,
  RabbitmqModuleOptions,
  RabbitmqQueue,
  RabbitmqQueueBinding,
} from './rabbitmq.interfaces';
