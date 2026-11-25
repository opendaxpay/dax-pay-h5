/**
 * 日期时间格式化工具（基于 dayjs）
 *
 * - 后端时间字段统一为 `timestamptz(6)`，返回带偏移的 ISO 8601，此处 `.local()` 转为浏览器本地时区显示
 * - 例外：`/unipay/gateway/order` 的 `expiredTime` / `payTime` 在旧版本后端为东八区无时区串（新版已输出 ISO），
 *   不可按浏览器本地时区解读，解析统一走 [parseServerTime] 以兼容新旧后端
 * - 日期/日期时间统一使用 ISO 8601 年-月-日顺序（`YYYY-MM-DD`），消除各国 MM/DD vs DD/MM 歧义
 * - dayjs 全局 locale 由 `setupI18n` 的副作用函数随语言切换同步（仅影响相对时间 fromNow 的本地化文本）
 */
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import localizedFormat from 'dayjs/plugin/localizedFormat'
import relativeTime from 'dayjs/plugin/relativeTime'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'
import 'dayjs/locale/en'
import 'dayjs/locale/id'
import 'dayjs/locale/ja'
import 'dayjs/locale/ko'
import 'dayjs/locale/ms'
import 'dayjs/locale/th'
import 'dayjs/locale/vi'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/zh-hk'
import 'dayjs/locale/zh-tw'

dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(customParseFormat)
dayjs.extend(localizedFormat)
dayjs.extend(relativeTime)

/**
 * 统一日期格式
 *
 * 采用 ISO 8601 年-月-日（`YYYY-MM-DD`），不随语言变化，
 * 以消除 US 的 `MM/DD/YYYY` 与欧洲的 `DD/MM/YYYY` 之间的歧义。
 */
const DATE_FORMAT = 'YYYY-MM-DD'

/** 统一日期时间格式 */
const DATETIME_FORMAT = 'YYYY-MM-DD HH:mm'

/**
 * 解析后端时间串为时间戳（ms），解析失败返回 `NaN`
 *
 * - 带时区信息（`Z` / `±HH:mm`）的 ISO 串：按原生语义解析
 * - `yyyy-MM-dd HH:mm:ss` 无时区串：按东八区解析（unipay 对外报文口径）；若按浏览器本地时区解读，
 *   非东八区设备的倒计时、过期判定与时间显示会整体偏移一个时区差
 * @param text 后端返回的时间字符串
 */
export function parseServerTime(text?: string | null): number {
  if (!text) {
    return Number.NaN
  }
  const str = text.trim()
  // 带时区信息的 ISO 串交给原生解析
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    return Date.parse(str)
  }
  // 无时区字面量补上东八区偏移后再解析，不依赖各引擎对非标准格式的宽松解析
  const matched = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(str)
  if (!matched) {
    return Number.NaN
  }
  const [, year, month, day, hour, minute, second] = matched
  return Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second ?? '00'}+08:00`)
}

/**
 * 后端时间串转浏览器本地时区的 dayjs 对象（非法输入为 invalid dayjs）
 *
 * 认不出的格式回落 dayjs 原生解析，保持既有行为
 */
function toLocalDayjs(text: string) {
  const ms = parseServerTime(text)
  return dayjs(Number.isNaN(ms) ? text : ms).local()
}

/**
 * 格式化为日期（`YYYY-MM-DD`，统一格式不随语言变化）
 * @param iso ISO 8601 字符串（可带时区偏移）或东八区无时区串，转浏览器本地时区显示
 */
export function formatDate(iso?: string | null): string {
  if (!iso) {
    return ''
  }
  const d = toLocalDayjs(iso)
  return d.isValid() ? d.format(DATE_FORMAT) : ''
}

/**
 * 格式化为日期时间（`YYYY-MM-DD HH:mm`，统一格式不随语言变化）
 * @param iso ISO 8601 字符串（可带时区偏移）或东八区无时区串，转浏览器本地时区显示
 */
export function formatDateTime(iso?: string | null): string {
  if (!iso) {
    return ''
  }
  const d = toLocalDayjs(iso)
  return d.isValid() ? d.format(DATETIME_FORMAT) : ''
}

/**
 * 相对时间（如"3分钟前"/"3 minutes ago"），跟随 dayjs 全局 locale 本地化
 * @param iso ISO 8601 字符串（可带时区偏移）或东八区无时区串，转浏览器本地时区显示
 */
export function formatRelativeTime(iso?: string | null): string {
  if (!iso) {
    return ''
  }
  const d = toLocalDayjs(iso)
  return d.isValid() ? d.fromNow() : ''
}
