-- 为评论增加「反对」计数字段（配合前端 赞同/反对/回复 按钮）
-- 执行环境：Supabase SQL Editor
-- 幂等：可重复执行
ALTER TABLE wl_comment
  ADD COLUMN IF NOT EXISTS dislike int DEFAULT 0;

UPDATE wl_comment SET dislike = 0 WHERE dislike IS NULL;
