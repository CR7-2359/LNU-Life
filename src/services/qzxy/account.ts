import { qzxyApi, QzxyAuthError, qzxyMessage } from './client'

export interface QzxyAccountSummary {
  name: string
  studentId: string
  schoolName: string
  campusBalance: string | null
  walletMoney: string | null
  signStatus: number | null
}

/** 拉取账号信息（姓名/学号）、一卡通余额、钱包余额、学校名；各接口失败互不影响 */
export async function fetchQzxyAccountSummary(): Promise<QzxyAccountSummary> {
  const summary: QzxyAccountSummary = {
    name: '',
    studentId: '',
    schoolName: '',
    campusBalance: null,
    walletMoney: null,
    signStatus: null
  }

  try {
    const info = await qzxyApi.accountInfo()
    if (info.success && info.data) {
      summary.name = String(info.data.name ?? '')
      summary.studentId = String(info.data.idCardNumber ?? '')
    }
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
  }

  try {
    const campus = await qzxyApi.campusInfo()
    if (campus.success && campus.data) {
      const amt = campus.data.amount
      if (amt !== null && amt !== undefined && String(amt).trim() !== '') {
        summary.campusBalance = String(amt)
      }
      summary.signStatus = campus.data.signStatus ?? null
      if (!summary.name && campus.data.studentName) summary.name = campus.data.studentName
      if (!summary.studentId && campus.data.studentNumber) summary.studentId = campus.data.studentNumber
    }
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
  }

  try {
    const wallet = await qzxyApi.wallet()
    if (wallet.success && wallet.data) {
      const money = wallet.data.money ?? wallet.data.accountRealMoney ?? null
      if (money !== null && money !== undefined && String(money).trim() !== '') {
        summary.walletMoney = String(money)
      }
    }
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
  }

  try {
    const project = await qzxyApi.projectInfo()
    if (project.success && project.data?.projectName) {
      summary.schoolName = String(project.data.projectName)
    }
  } catch (e) {
    if (e instanceof QzxyAuthError) throw e
  }

  return summary
}

export { qzxyMessage }