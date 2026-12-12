-- 写真の容量上限を判定できるようにする。
-- これまでサイズをどこにも持っておらず、1ユーザーが際限なく
-- アップロードできる状態だった（Supabase 無料枠は 1GB）。
--
-- NULL 許容で追加するので、既存コードのまま流して問題ない。

ALTER TABLE photos ADD COLUMN IF NOT EXISTS size_bytes INTEGER;

-- 既存行はストレージのメタデータから埋める
UPDATE photos p
SET size_bytes = (o.metadata->>'size')::int
FROM storage.objects o
WHERE o.bucket_id = 'book-photos'
  AND o.name = p.storage_path
  AND p.size_bytes IS NULL;

-- 合計を出すクエリ用
CREATE INDEX IF NOT EXISTS photos_user_id_size_idx ON photos (user_id) INCLUDE (size_bytes);
