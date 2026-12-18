import { PrismaService } from '../../prisma/prisma.service';
import { PrismaSavedItemsRepository } from './saved-items.repository';

/** Validates src/modules/saved-items/saved-items.repository.ts PrismaSavedItemsRepository. */
describe('PrismaSavedItemsRepository.deleteAllForUser', () => {
  it('when rows are deleted, then it returns the count Prisma reports', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
    const prisma = { savedItem: { deleteMany } } as unknown as PrismaService;
    const repository = new PrismaSavedItemsRepository(prisma);

    const count = await repository.deleteAllForUser('user-1');

    expect(count).toBe(3);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('when Prisma rejects, then the rejection propagates unchanged', async () => {
    const cause = new Error('database unavailable');
    const deleteMany = jest.fn().mockRejectedValue(cause);
    const prisma = { savedItem: { deleteMany } } as unknown as PrismaService;
    const repository = new PrismaSavedItemsRepository(prisma);

    await expect(repository.deleteAllForUser('user-1')).rejects.toBe(cause);
  });
});
