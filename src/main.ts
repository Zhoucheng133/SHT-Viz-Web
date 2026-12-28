import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import "./style.css";
import { createI18n } from 'vue-i18n';
import { enUS } from './i18n/en_us.ts';
import { zhCN } from './i18n/zh_cn.ts';
import { zhTW } from './i18n/zh_tw.ts';

// Get saved locale or default to browser language / zh-CN
const getInitialLocale = () => {
  const saved = localStorage.getItem('locale');
  if (saved && ['en', 'zh-CN', 'zh-TW'].includes(saved)) {
    return saved;
  }
  const browserLang = navigator.language || (navigator as any).userLanguage;
  if (browserLang.toLowerCase().includes('tw') || browserLang.toLowerCase().includes('hk')) {
    return 'zh-TW';
  }
  if (browserLang.toLowerCase().includes('zh')) {
    return 'zh-CN';
  }
  return 'en';
};

const initialLocale = getInitialLocale();
document.documentElement.lang = initialLocale;

const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: 'en',
  messages: {
    en: enUS,
    'zh-CN': zhCN,
    'zh-TW': zhTW,
  }
});

const pinia = createPinia();
const app = createApp(App);
app.use(pinia);
app.use(i18n);
app.mount('#app');
