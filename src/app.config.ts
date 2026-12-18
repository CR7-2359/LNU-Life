export default defineAppConfig({
  pages: [
    'pages/shower/index',
    'pages/laundry/index',
    'pages/mine/index',
    'pages/login/index',
    'pages/laundry-pay/index'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: 'LNU Life',
    navigationBarTextStyle: 'black',
    backgroundColor: '#f5f5f7'
  },
  tabBar: {
    color: '#8e8e93',
    selectedColor: '#111111',
    backgroundColor: '#ffffff',
    borderStyle: 'white',
    list: [
      { pagePath: 'pages/shower/index', text: '洗澡', iconPath: 'assets/tabbar/shower.png', selectedIconPath: 'assets/tabbar/shower-active.png' },
      { pagePath: 'pages/laundry/index', text: '洗衣', iconPath: 'assets/tabbar/laundry.png', selectedIconPath: 'assets/tabbar/laundry-active.png' },
      { pagePath: 'pages/mine/index', text: '我的', iconPath: 'assets/tabbar/mine.png', selectedIconPath: 'assets/tabbar/mine-active.png' }
    ]
  }
})
