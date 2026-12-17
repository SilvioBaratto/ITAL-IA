import { Controller, Post, Get, Body, Res, Request, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { ChatbotService } from './chatbot.service';
import { ChatRequestSchema, type ChatRequestDto } from './dto/chat.dto';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('Chatbot')
@ApiBearerAuth()
@Controller('chat')
export class ChatbotController {
  private readonly logger = new Logger(ChatbotController.name);

  constructor(private readonly chatbotService: ChatbotService) {}

  @Post('stream')
  @ApiOperation({ summary: 'Stream a chat response (SSE)' })
  async streamChat(
    @Body({ schema: ChatRequestSchema }) chatRequest: ChatRequestDto,
    @Res() res: Response,
    @Request() req: any,
  ): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    // A client disconnect (tab closed, network drop) fires 'close' on the
    // response without us ever calling end() ourselves — without this, the
    // in-flight LLM call would keep running, unobserved, to completion.
    const abortController = new AbortController();
    res.on('close', () => abortController.abort());

    // The 'close' listener above can fire mid-loop; writing to an
    // already-closed response throws or emits an async stream error.
    const isClosed = () => res.writableEnded || res.destroyed;

    try {
      for await (const chunk of this.chatbotService.streamChat(
        chatRequest,
        req.user?.id,
        abortController.signal,
      )) {
        if (isClosed()) break;
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    } catch (error) {
      this.logger.error(`SSE write/serialize error: ${error}`);
      if (!isClosed()) {
        res.write(
          `data: ${JSON.stringify({ type: 'error', data: { text: 'Error generating response' }, done: true })}\n\n`,
        );
      }
    } finally {
      if (!isClosed()) res.end();
    }
  }

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Chatbot health check' })
  health() {
    return { status: 'ok', service: 'chatbot' };
  }
}
