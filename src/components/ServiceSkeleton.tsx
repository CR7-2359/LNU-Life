import { View } from '@tarojs/components'
import { PageHeading, PageNav, PageShell, Section, SectionHeading } from './ui'

export const previewSkeleton = process.env.NODE_ENV === 'development' &&
  process.env.TARO_ENV === 'h5' && typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('skeleton') === '1'

export function AccountSkeleton() {
  return (
    <View className="account-strip service-skeleton" aria-label="正在加载账户">
      <View className="grow">
        <View className="placeholder-line" />
        <View className="placeholder-line placeholder-line--sub" />
      </View>
      <View className="account-strip__side">
        <View className="placeholder-line placeholder-line--label" />
        <View className="placeholder-line placeholder-line--amount" />
      </View>
    </View>
  )
}

export function RowSkeletons({ bills = false }: { bills?: boolean }) {
  return (
    <View className="service-skeleton" aria-label={bills ? '正在加载记录' : '正在加载设备'}>
      {[0, 1].map(i => (
        <View key={i} className={bills ? 'bill-row' : 'device-row device-row--separated'}>
          {!bills && <View className="device-glyph" />}
          <View className={bills ? 'bill-row__main' : 'device-row__main'}>
            <View className="placeholder-line" />
            <View className="placeholder-line placeholder-line--sub" />
          </View>
          <View className={bills ? 'placeholder-line placeholder-line--label' : 'placeholder-line placeholder-line--action'} />
        </View>
      ))}
    </View>
  )
}

export function SkeletonPreview({ laundry = false }: { laundry?: boolean }) {
  return (
    <PageShell>
      <PageNav />
      <PageHeading title={laundry ? '洗衣' : '洗澡'} subtitle={laundry ? '校园自助洗衣机' : '宿舍热水器'} />
      <AccountSkeleton />
      <Section>
        <SectionHeading title={laundry ? '最近使用' : '常用热水器'} />
        <RowSkeletons />
      </Section>
      <Section>
        <SectionHeading title={laundry ? '洗衣订单' : '洗澡账单'} meta="加载中" />
        <RowSkeletons bills />
      </Section>
    </PageShell>
  )
}
