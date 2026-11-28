/**
 * 生产构建产物门禁: mock 拟真支付能力不得进入生产包
 *
 * H5 的 jsapi 分流会在开发构建里识别 mock 通道 prepay 的 `mockPayUrl` 并整页跳转
 * mock 子应用的拟真收银页(/#/wxpay/{tradeNo});
 * 生产构建已用 import.meta.env.DEV 剔除该分支, 本门禁兜底校验产物无残留
 * (防止误用非 production 模式构建出带"外部地址跳转"能力的正式包)。
 *
 * 用法: node ./build/script/check-prod-bundle.mjs [产物目录]
 *   不传目录: 扫描 dist/vant-mobile(与 package.json 的 build 链一致)
 *   传入目录: 扫描指定产物目录(相对路径按仓根解析), 供产物构建到别处时单独校验
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

// 默认产物目录, 须与 build/constant.ts 的 OUTPUT_DIR 保持一致
const DEFAULT_DIST_DIR = path.resolve(process.cwd(), 'dist', 'vant-mobile')

// 参与文本扫描的产物后缀
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.html', '.json', '.css'])
// 命中即失败的残留特征
const PATTERNS = [
  { name: 'mockPayUrl 字段', re: /mockPayUrl/ },
  { name: '拟真支付页路径', re: /#\/wxpay\// },
  { name: 'mock 网关端口', re: /:10400\b/ },
]

const distRoot = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : DEFAULT_DIST_DIR

if (!fs.existsSync(distRoot)) {
  console.error(`[prod-guard] 产物目录不存在: ${distRoot}`)
  process.exit(1)
}

const hits = []
// 已扫描的文本产物数, 为 0 说明目录传错或是空包, 同样判失败(避免空转过关)
let scanned = 0
/** 递归扫描产物文本文件 */
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full)
      continue
    }
    if (!TEXT_EXTENSIONS.has(path.extname(entry.name))) {
      continue
    }
    scanned++
    const text = fs.readFileSync(full, 'utf8')
    for (const item of PATTERNS) {
      if (item.re.test(text)) {
        hits.push(`${item.name} -> ${path.relative(distRoot, full)}`)
      }
    }
  }
}
walk(distRoot)

if (hits.length > 0) {
  console.error('[prod-guard] H5 生产包混入 mock 拟真支付能力, 构建失败:')
  for (const hit of hits) {
    console.error(`  - ${hit}`)
  }
  process.exit(1)
}
if (scanned === 0) {
  console.error(`[prod-guard] 产物目录内没有可扫描的文本产物: ${distRoot}`)
  process.exit(1)
}
console.log(`[prod-guard] H5 生产包检查通过: 无 mock 拟真支付残留(已扫描 ${scanned} 个文本产物)`)
