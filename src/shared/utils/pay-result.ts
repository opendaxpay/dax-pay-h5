/**
 * 支付结果分发（按 payBodyType）
 *
 * 与后端 PayBodyTypeEnum 对齐；兼容历史 payBodyType=url
 */
import { isLinkPayBodyType, isQrCodePayBodyType, PayBodyType } from '@/shared/enums/pay-body-type'

/** 最小支付结果字段（收银台 / 聚合 / 码牌共用） */
export interface PayResultLike {
  status?: string
  payBody?: string
  payBodyType?: string
}

/** handlePayResult 动作类型 */
export type PayResultAction
  = | { type: 'success' }
    | { type: 'redirect', url: string }
    | { type: 'qrcode', content: string }
    | { type: 'form', html: string }
    | { type: 'jsapi', payload: string }
    | { type: 'stripe_intent', payload: string }
    | { type: 'poll' }
    | { type: 'unsupported', payBodyType?: string, payBody?: string }

export interface HandlePayResultOptions {
  /** 是否用 location.replace 跳转链接（默认 href） */
  replace?: boolean
}

/**
 * 解析支付接口返回，得到前端应执行的动作
 * 不直接操作 DOM/路由，由调用方根据 action 处理
 */
export function resolvePayResult(
  result?: PayResultLike | null,
  _options?: HandlePayResultOptions,
): PayResultAction {
  if (!result) {
    return { type: 'poll' }
  }

  // 同步成功
  if (result.status === 'success') {
    return { type: 'success' }
  }

  const body = result.payBody
  const bodyType = result.payBodyType

  if (body && isLinkPayBodyType(bodyType)) {
    return { type: 'redirect', url: body }
  }

  if (body && isQrCodePayBodyType(bodyType)) {
    return { type: 'qrcode', content: body }
  }

  if (body && bodyType === PayBodyType.FROM) {
    return { type: 'form', html: body }
  }

  if (body && bodyType === PayBodyType.JSAPI) {
    // mock 通道拟真 prepay 附加 mockPayUrl(指向 mock 子应用拟真支付页):
    // 非微信环境无 WeixinJSBridge 可调, 直接跳转拟真支付页完成支付演练
    // 仅开发构建生效: 生产构建 import.meta.env.DEV 折叠为 false, 整段分支不进产物
    // (build/script/check-prod-bundle.mjs 兜底校验), 行为回到原样下发 jsapi 参数体
    if (import.meta.env.DEV) {
      const mockPayUrl = extractMockPayUrl(body)
      if (mockPayUrl) {
        return { type: 'redirect', url: mockPayUrl }
      }
    }
    return { type: 'jsapi', payload: body }
  }

  // Stripe Checkout Session: 跳转 URL(与 link 分支行为一致)
  if (body && bodyType === PayBodyType.STRIPE_CHECKOUT) {
    return { type: 'redirect', url: body }
  }

  // Stripe PaymentIntent: client_secret(JSON 或纯字符串), 由调用方弹 Elements 卡输入面板
  if (body && bodyType === PayBodyType.STRIPE_INTENT) {
    return { type: 'stripe_intent', payload: body }
  }

  // json / identifier / 未知：有 body 时先轮询并交给上层展示；无 body 纯轮询
  if (body && (bodyType === PayBodyType.JSON || bodyType === PayBodyType.IDENTIFIER)) {
    return { type: 'unsupported', payBodyType: bodyType, payBody: body }
  }

  if (body && bodyType) {
    return { type: 'unsupported', payBodyType: bodyType, payBody: body }
  }

  return { type: 'poll' }
}

/**
 * 从 jsapi payBody JSON 中提取 mock 通道附加的拟真支付页地址
 *
 * mock 通道(jsapi 演练)在 prepay 返回体中附加 mockPayUrl 字段,
 * 非 mock 通道(真实微信 prepay)无此字段, 返回 undefined
 *
 * 仅开发构建被调用(调用点均以 import.meta.env.DEV 门控), 生产构建整函数不进产物;
 * 新增调用点必须同样包在 import.meta.env.DEV 判断内
 */
export function extractMockPayUrl(payload: string): string | undefined {
  try {
    const parsed = JSON.parse(payload) as { mockPayUrl?: string }
    return typeof parsed.mockPayUrl === 'string' && parsed.mockPayUrl ? parsed.mockPayUrl : undefined
  }
  catch {
    return undefined
  }
}

/**
 * 钱包宿主环境内, 二维码内容是否可直接跳转打开
 *
 * 聚合码链接(http URL)由通道侧按 UA 分流拉起对应钱包支付;
 * 微信/支付宝客户端内直接跳转即可完成支付, 避免展示二维码的死局
 * (钱包内无法扫自己屏幕上的码, canvas 二维码也不支持长按识别)。
 * 钱包外(browser 等场景)仍应展示二维码供用户手机扫。
 */
export function isRedirectableQrInWallet(
  clientEnv: string | undefined,
  content: string,
): boolean {
  return (clientEnv === 'wechat' || clientEnv === 'alipay')
    && /^https?:\/\//i.test(content)
}

/**
 * 执行跳转链接
 */
export function redirectToPayUrl(url: string, replace = false): void {
  if (replace) {
    window.location.replace(url)
  }
  else {
    window.location.href = url
  }
}

/**
 * 将通道返回的 form HTML 写入并自动提交
 */
export function submitPayForm(html: string): void {
  const wrapper = document.createElement('div')
  wrapper.style.display = 'none'
  wrapper.innerHTML = html
  document.body.appendChild(wrapper)
  const form = wrapper.querySelector('form')
  if (form) {
    form.submit()
  }
  else {
    // 非标准 form 片段时尝试整段作为可点击内容（兜底）
    document.body.appendChild(wrapper)
  }
}

/**
 * 商户回跳地址是否安全: 仅允许 http/https 绝对地址
 *
 * 商户 returnUrl / 平台拼接的 redirectUrl 都是绝对地址, 非 http(s) 协议
 * (如 `javascript:`) 会在收银台域执行站外脚本, 必须拒绝。
 */
export function isSafeMerchantRedirectUrl(url?: null | string): boolean {
  return !!url && /^https?:\/\/.+/i.test(url.trim())
}

/**
 * 跳转商户 returnUrl/redirectUrl(仅 http/https 绝对地址)
 *
 * @returns true 已跳转; false 地址不安全(未跳转, 由调用方兜底)
 */
export function redirectToMerchantUrl(url?: null | string, replace = false): boolean {
  if (!url || !isSafeMerchantRedirectUrl(url)) {
    return false
  }
  const target = url.trim()
  if (replace) {
    window.location.replace(target)
  }
  else {
    window.location.href = target
  }
  return true
}
