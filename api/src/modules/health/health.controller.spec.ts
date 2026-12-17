import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';
import { HealthController } from './health.controller';
import { PrismaService } from '../../prisma/prisma.service';
import { QDRANT_SERVICE } from '../qdrant/qdrant.tokens';

describe('HealthController', () => {
  let controller: HealthController;
  const mockPrisma = { isHealthy: jest.fn() };
  const mockQdrant = { isHealthy: jest.fn() };

  function mockResponse(): { res: Response; status: jest.Mock } {
    const status = jest.fn().mockReturnThis();
    return { res: { status } as unknown as Response, status };
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QDRANT_SERVICE, useValue: mockQdrant },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
    jest.clearAllMocks();
  });

  it('returns 200 and status ok when the database and Qdrant are both healthy', async () => {
    mockPrisma.isHealthy.mockResolvedValue(true);
    mockQdrant.isHealthy.mockResolvedValue(true);
    const { res, status } = mockResponse();

    const result = await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(result).toEqual({ status: 'ok', database: 'connected', qdrant: 'connected' });
  });

  it('returns 503 and reports the database as disconnected when only the database is down', async () => {
    mockPrisma.isHealthy.mockResolvedValue(false);
    mockQdrant.isHealthy.mockResolvedValue(true);
    const { res, status } = mockResponse();

    const result = await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(result).toEqual({ status: 'degraded', database: 'disconnected', qdrant: 'connected' });
  });

  it('returns 503 and reports Qdrant as disconnected when only Qdrant is down', async () => {
    mockPrisma.isHealthy.mockResolvedValue(true);
    mockQdrant.isHealthy.mockResolvedValue(false);
    const { res, status } = mockResponse();

    const result = await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(result).toEqual({ status: 'degraded', database: 'connected', qdrant: 'disconnected' });
  });

  it('returns 503 and reports both dependencies as disconnected when both are down', async () => {
    mockPrisma.isHealthy.mockResolvedValue(false);
    mockQdrant.isHealthy.mockResolvedValue(false);
    const { res, status } = mockResponse();

    const result = await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(result).toEqual({
      status: 'degraded',
      database: 'disconnected',
      qdrant: 'disconnected',
    });
  });
});
