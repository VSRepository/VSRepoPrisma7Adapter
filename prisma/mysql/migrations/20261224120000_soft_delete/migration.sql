-- AlterTable
ALTER TABLE `Address` ADD COLUMN `deletedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Post` ADD COLUMN `deletedAt` DATETIME(3) NULL;

