import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { ChatGraphService } from './graph/chat-graph.service';

@Module({
  imports: [LlmModule],
  controllers: [ChatbotController],
  providers: [ChatbotService, ChatGraphService],
})
export class ChatbotModule {}
