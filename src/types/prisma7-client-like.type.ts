/**
 * Duck-typing for a PrismaClient, also when it was created with `$extends`.
 *
 * @publicApi
 */
export type Prisma7ClientLike = {
    $executeRaw: any;
    $executeRawUnsafe: any;
    $queryRaw: any;
    $queryRawUnsafe: any;
    $connect: any;
    $transaction?: (fn: (tx: any) => any) => any;
};
