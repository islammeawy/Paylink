import { Global, Module } from "@nestjs/common";
import { InMemoryMessageBroker } from "./in-memory-message-broker";
import { MESSAGE_BROKER_PORT } from "./message-broker.port";
import { RabbitMqMessageBroker } from "./rabbitmq-message-broker";

@Global()
@Module({
  providers: [
    {
      provide: MESSAGE_BROKER_PORT,
      useFactory: () => {
        const rabbitUrl = process.env.RABBITMQ_URL?.trim();
        if (rabbitUrl) {
          return new RabbitMqMessageBroker(rabbitUrl);
        }
        return new InMemoryMessageBroker();
      },
    },
  ],
  exports: [MESSAGE_BROKER_PORT],
})
export class MessagingModule {}
