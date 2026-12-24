-- School Event Passes (date-wise stored, class-wise A4 printable passes)
CREATE TABLE `schoolevent` (
    `id` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `nameGu` VARCHAR(191) NULL,
    `eventDate` VARCHAR(191) NOT NULL,
    `eventTime` VARCHAR(191) NULL,
    `venue` VARCHAR(191) NULL,
    `academicYear` VARCHAR(191) NOT NULL DEFAULT '2026-27',
    `defaultPersonsAllowed` INTEGER NOT NULL DEFAULT 2,
    `passPerPage` INTEGER NOT NULL DEFAULT 6,
    `theme` VARCHAR(191) NOT NULL DEFAULT 'royal',
    `notes` TEXT NULL,
    `createdById` VARCHAR(191) NULL,

    INDEX `schoolevent_schoolId_eventDate_idx`(`schoolId`, `eventDate`),
    INDEX `schoolevent_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `eventpass` (
    `id` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `classId` VARCHAR(191) NULL,
    `passNumber` VARCHAR(191) NOT NULL,
    `personsAllowed` INTEGER NOT NULL DEFAULT 2,
    `classNameSnapshot` VARCHAR(191) NULL,
    `studentNameSnapshot` VARCHAR(191) NOT NULL,
    `grNumberSnapshot` VARCHAR(191) NULL,
    `rollNumberSnapshot` VARCHAR(191) NULL,
    `issuedDate` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `eventpass_eventId_studentId_key`(`eventId`, `studentId`),
    UNIQUE INDEX `eventpass_eventId_passNumber_key`(`eventId`, `passNumber`),
    INDEX `eventpass_schoolId_issuedDate_idx`(`schoolId`, `issuedDate`),
    INDEX `eventpass_eventId_classId_idx`(`eventId`, `classId`),
    INDEX `eventpass_studentId_idx`(`studentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `schoolevent` ADD CONSTRAINT `schoolevent_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `school`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `eventpass` ADD CONSTRAINT `eventpass_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `schoolevent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `eventpass` ADD CONSTRAINT `eventpass_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `school`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `eventpass` ADD CONSTRAINT `eventpass_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `student`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `eventpass` ADD CONSTRAINT `eventpass_classId_fkey` FOREIGN KEY (`classId`) REFERENCES `schoolclass`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
