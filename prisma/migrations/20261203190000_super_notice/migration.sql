-- Super Admin broadcast notices (fan-out copies stay in `notification`)
CREATE TABLE `super_notice` (
    `id` VARCHAR(191) NOT NULL,
    `noticeId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `imageUrl` VARCHAR(191) NULL,
    `audience` VARCHAR(191) NOT NULL DEFAULT 'all',
    `targetAll` BOOLEAN NOT NULL DEFAULT true,
    `schoolIdsJson` TEXT NULL,
    `schoolNamesJson` TEXT NULL,
    `priority` VARCHAR(191) NOT NULL DEFAULT 'normal',
    `category` VARCHAR(191) NOT NULL DEFAULT 'general',
    `showPopup` BOOLEAN NOT NULL DEFAULT true,
    `pinned` BOOLEAN NOT NULL DEFAULT false,
    `expiresAt` DATETIME(3) NULL,
    `sentCount` INTEGER NOT NULL DEFAULT 0,
    `createdById` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `super_notice_noticeId_key`(`noticeId`),
    INDEX `super_notice_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
