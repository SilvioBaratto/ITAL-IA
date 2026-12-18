import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Injection token for {@link SavedItemsRepository}. */
export const SAVED_ITEMS_REPOSITORY = Symbol('SAVED_ITEMS_REPOSITORY');

/**
 * Data access for saved items, behind a port so a caller outside this module (account deletion)
 * depends on an interface instead of reaching into the Prisma client directly.
 */
export interface SavedItemsRepository {
  /**
   * Deletes every saved item belonging to `userId`.
   *
   * @returns The number of rows deleted. Idempotent: a retry after a partial failure just matches
   *   fewer rows, since the rows it already removed are gone.
   */
  deleteAllForUser(userId: string): Promise<number>;
}

/** Prisma-backed {@link SavedItemsRepository}. */
@Injectable()
export class PrismaSavedItemsRepository implements SavedItemsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async deleteAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.savedItem.deleteMany({ where: { userId } });
    return count;
  }
}
