-- ExamResult.remarks holds term-wise marks JSON (scores/internalScores/absent).
-- varchar(191) silently truncated longer JSON, corrupting term marks.
ALTER TABLE `examresult` MODIFY `remarks` TEXT NULL;
