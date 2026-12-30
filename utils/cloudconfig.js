/**
 * 云开发配置
 *
 * ENV_ID：云开发环境 ID（微信开发者工具 → 云开发控制台 → 设置 → 环境 ID，形如 cloud1-9gxxxxxx）。
 *         留空则使用账号下的「默认环境」——只有开通了一个环境时才能留空。
 * GROUP：  家庭组名。所有用同一个 GROUP 的手机共享同一份数据。
 *          想给亲家另开一份数据，把它改成比如 'inlaws' 就行。
 * ENABLE_CLOUD：临时关掉云同步（比如云环境欠费了），改成 false 就退回纯本地。
 */
module.exports = {
  ENV_ID: 'give-me-delicious-d6d9fg319756fb',
  GROUP: 'family',
  // PG 模式云存储必须先建桶，且上传路径第一段是桶名。控制台创建的桶名默认用 default。
  // 若你建桶时用了别的名字，把这里改成实际桶名。
  BUCKET: 'default',
  ENABLE_CLOUD: true
};
