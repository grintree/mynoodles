-- 家里的点菜本 · PG 云存储访问策略（家庭自用）
-- 作用：家人小程序可以查看(SELECT)和上传(INSERT)菜品封面/材料图标；
--      不开放修改和删除，文件名由时间戳+随机串生成，不可枚举覆盖。
-- 执行位置：腾讯云 CloudBase 控制台 → PostgreSQL → SQL 编辑器。
-- 前提：已在「云存储 → 存储桶管理」创建名为 default 的桶。
-- 若你的桶 ID 不是 default，请把下面所有 'default' 换成实际桶 ID。

-- 1) 允许小程序读取桶信息（Storage API 校验桶时需要）
DROP POLICY IF EXISTS family_buckets_read ON storage.buckets;
CREATE POLICY family_buckets_read ON storage.buckets
  FOR SELECT TO anon, authenticated
  USING (true);

-- 2) 允许读取桶内文件（图片显示 / 换临时链接）
DROP POLICY IF EXISTS family_objects_read ON storage.objects;
CREATE POLICY family_objects_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'default');

-- 3) 允许上传新文件（不允许覆盖、修改、删除）
DROP POLICY IF EXISTS family_objects_insert ON storage.objects;
CREATE POLICY family_objects_insert ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'default');

-- 可选：把桶标记为公开（仅元数据标记，真正读权限以上面的 SELECT 策略为准）
UPDATE storage.buckets SET public = true WHERE id = 'default' OR name = 'default';
