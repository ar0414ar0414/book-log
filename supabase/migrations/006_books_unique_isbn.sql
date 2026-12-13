-- 同じ本を二重登録できてしまう問題への対応。
--
-- ISBN-10 と ISBN-13 が混在しており（4479797939 と 9784479797937 は同じ本）、
-- 文字列のまま比べても重複を検出できない。ISBN-13 に揃えたうえで
-- (user_id, isbn) に一意制約を置く。
--
-- ISBN を持たない手入力の本は対象外（NULL は重複扱いしない）。

-- 1. 既存の ISBN-10 を ISBN-13 へ正規化する。
--    検査数字は付け替えが必要なので計算する。
WITH normalized AS (
  SELECT
    id,
    '978' || left(regexp_replace(isbn, '[^0-9Xx]', '', 'g'), 9) AS body
  FROM books
  WHERE isbn IS NOT NULL
    AND regexp_replace(isbn, '[^0-9Xx]', '', 'g') ~ '^[0-9]{9}[0-9Xx]$'
),
with_check AS (
  SELECT
    id,
    body,
    (10 - (
      (SELECT sum(substr(body, i, 1)::int * CASE WHEN i % 2 = 1 THEN 1 ELSE 3 END)
       FROM generate_series(1, 12) AS i)
      % 10
    )) % 10 AS check_digit
  FROM normalized
)
UPDATE books b
SET isbn = w.body || w.check_digit
FROM with_check w
WHERE b.id = w.id;

-- 2. 重複を防ぐ。ISBN が無い本（NULL / 空文字）は対象にしない
CREATE UNIQUE INDEX IF NOT EXISTS books_user_id_isbn_unique
  ON books (user_id, isbn)
  WHERE isbn IS NOT NULL AND isbn <> '';
