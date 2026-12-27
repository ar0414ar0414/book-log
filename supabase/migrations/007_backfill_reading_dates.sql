-- 読了・読中なのに日付が空の本を埋める。
--
-- これまでステータスを変えても日付が入らず、統計は読了日が無い場合に
-- updated_at で代用していた。そのためメモを直すだけで「読み終えた月」が
-- 移動してしまう状態だった（実データでは読了 9 冊すべてが該当）。
--
-- 真の日付は分からないので、いま画面に出ている値（updated_at）で固定する。
-- これで過去の統計は変わらず、今後はずれなくなる。
-- 以後は API 側がステータス変更時に当日を入れる。

UPDATE books
SET finished_at = updated_at
WHERE status = 'done' AND finished_at IS NULL;

-- 開始日は読み始めた時点が分からないため、登録日を使う。
-- 平均読了日数の計算に入るので、読了日より後にならないようにする。
UPDATE books
SET started_at = LEAST(created_at, COALESCE(finished_at, created_at))
WHERE status IN ('reading', 'done') AND started_at IS NULL;
