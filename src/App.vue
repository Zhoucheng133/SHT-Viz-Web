<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import axios from 'axios'
import * as echarts from 'echarts'
import dayjs from 'dayjs'
import { 
  Thermometer, 
  Droplets, 
  TrendingUp, 
  TrendingDown, 
  Calendar, 
  RefreshCw, 
  Sun, 
  Moon, 
  BarChart2,
  Clock,
  Laptop,
  Languages,
  ChevronDown,
  Check
} from 'lucide-vue-next'

const { t, locale } = useI18n()

// Reactive state
const currentTemp = ref<number | null>(null)
const currentHumidity = ref<number | null>(null)
const todayMaxTemp = ref<number | null>(null)
const todayMinTemp = ref<number | null>(null)
const todayMaxHumidity = ref<number | null>(null)
const todayMinHumidity = ref<number | null>(null)
const lastUpdated = ref<string>('--:--:--')
const loading = ref<boolean>(false)

// Theme state: 'auto' | 'light' | 'dark'
const themeMode = ref<string>('auto')
const isDark = ref<boolean>(true)

// Dropdown state
const langOpen = ref(false)
const themeOpen = ref(false)
const langDropdownRef = ref<HTMLElement | null>(null)
const themeDropdownRef = ref<HTMLElement | null>(null)

const languageOptions = computed(() => [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en', label: 'English' }
])

const themeOptions = computed(() => [
  { value: 'auto', label: t('theme.auto'), icon: Laptop },
  { value: 'light', label: t('theme.light'), icon: Sun },
  { value: 'dark', label: t('theme.dark'), icon: Moon }
])

const currentLanguageLabel = computed(() => {
  return languageOptions.value.find(o => o.value === locale.value)?.label ?? 'Language'
})

const currentThemeLabel = computed(() => {
  return themeOptions.value.find(o => o.value === themeMode.value)?.label ?? t('theme.auto')
})

const currentThemeIcon = computed(() => {
  return themeOptions.value.find(o => o.value === themeMode.value)?.icon ?? Laptop
})

// Keep browser-facing language metadata in sync with i18n locale
watch(locale, (newLocale) => {
  document.documentElement.lang = newLocale
  document.title = t('title')
}, { immediate: true })

// Language switch
const selectLocale = (selectedLocale: string) => {
  locale.value = selectedLocale
  localStorage.setItem('locale', selectedLocale)
  langOpen.value = false
}

// Charts refs
const todayChartRef = ref<HTMLElement | null>(null)
const recentChartRef = ref<HTMLElement | null>(null)

let todayChartInstance: echarts.ECharts | null = null
let recentChartInstance: echarts.ECharts | null = null
let timer: any = null

// Apply theme based on mode
const applyTheme = (mode: string) => {
  themeMode.value = mode
  localStorage.setItem('themeMode', mode)

  let dark = false
  if (mode === 'auto') {
    dark = window.matchMedia('(prefers-color-scheme: dark)').matches
  } else if (mode === 'dark') {
    dark = true
  } else {
    dark = false
  }

  isDark.value = dark
  const root = document.documentElement
  if (dark) {
    root.classList.add('dark')
    root.style.colorScheme = 'dark'
  } else {
    root.classList.remove('dark')
    root.style.colorScheme = 'light'
  }
  updateChartsTheme()
}

const selectTheme = (mode: string) => {
  applyTheme(mode)
  themeOpen.value = false
}

const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

const handleSystemThemeChange = () => {
  if (themeMode.value === 'auto') {
    applyTheme('auto')
  }
}

const handleDocumentClick = (event: MouseEvent) => {
  const target = event.target as Node
  if (langDropdownRef.value && !langDropdownRef.value.contains(target)) {
    langOpen.value = false
  }
  if (themeDropdownRef.value && !themeDropdownRef.value.contains(target)) {
    themeOpen.value = false
  }
}

const handleDocumentKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    langOpen.value = false
    themeOpen.value = false
  }
}

// Fetch current sensor data
const fetchCurrentData = async () => {
  try {
    const res = await axios.get('/api/get')
    if (res.data) {
      if (res.data.temperature !== undefined) currentTemp.value = res.data.temperature
      if (res.data.humidity !== undefined) currentHumidity.value = res.data.humidity
      lastUpdated.value = dayjs().format('YYYY-MM-DD HH:mm:ss')
    }
  } catch (err) {
    console.error('Failed to fetch current data', err)
  }
}

// Fetch today's summary & chart data
const fetchTodayData = async () => {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const day = now.getDate()

  try {
    // Today series data
    const res = await axios.get(`/api/get/day?year=${year}&month=${month}&day=${day}`)
    const list = res.data || []
    
    // Today min/max
    const maxRes = await axios.get(`/api/get/maxByDay?year=${year}&month=${month}&day=${day}`)
    const minRes = await axios.get(`/api/get/minByDay?year=${year}&month=${month}&day=${day}`)

    if (maxRes.data && maxRes.data.temperature !== undefined) {
      todayMaxTemp.value = maxRes.data.temperature
      todayMaxHumidity.value = maxRes.data.humidity
    } else if (list.length > 0) {
      todayMaxTemp.value = Math.max(...list.map((item: any) => item.temperature))
      todayMaxHumidity.value = Math.max(...list.map((item: any) => item.humidity))
    }

    if (minRes.data && minRes.data.temperature !== undefined) {
      todayMinTemp.value = minRes.data.temperature
      todayMinHumidity.value = minRes.data.humidity
    } else if (list.length > 0) {
      todayMinTemp.value = Math.min(...list.map((item: any) => item.temperature))
      todayMinHumidity.value = Math.min(...list.map((item: any) => item.humidity))
    }

    renderTodayChart(list)
  } catch (err) {
    console.error('Failed to fetch today data', err)
  }
}

// Fetch recent 60 days data
const fetchRecentData = async () => {
  try {
    const [tempRes, humiRes] = await Promise.all([
      axios.get('/api/get/recent/temperature?day=60'),
      axios.get('/api/get/recent/humidity?day=60')
    ])
    
    renderRecentChart(tempRes.data || [], humiRes.data || [])
  } catch (err) {
    console.error('Failed to fetch recent data', err)
  }
}

// Render Today's Chart
const renderTodayChart = (data: any[]) => {
  if (!todayChartRef.value) return
  if (!todayChartInstance) {
    todayChartInstance = echarts.init(todayChartRef.value)
  }

  const times = data.map(item => dayjs(item.timestamp).format('HH:mm'))
  const temps = data.map(item => item.temperature)
  const humis = data.map(item => item.humidity)

  const textColor = isDark.value ? '#94a3b8' : '#64748b'
  const gridColor = isDark.value ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)'

  const option: echarts.EChartsOption = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: isDark.value ? '#1e293b' : '#ffffff',
      borderColor: isDark.value ? '#334155' : '#e2e8f0',
      textStyle: {
        color: isDark.value ? '#f1f5f9' : '#1e293b'
      }
    },
    legend: {
      data: [t('chart.tempName'), t('chart.humiName')],
      textStyle: { color: textColor },
      top: 0,
      itemWidth: 25,
      itemHeight: 14,
      itemGap: 20,
      selected: {
        [t('chart.tempName')]: true,
        [t('chart.humiName')]: false
      }
    },
    grid: {
      top: 55,
      bottom: 30,
      left: 40,
      right: 40,
      containLabel: true
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: times,
      axisLine: { lineStyle: { color: textColor } },
      axisTick: { show: false }
    },
    yAxis: [
      {
        type: 'value',
        name: t('chart.tempUnit'),
        position: 'left',
        scale: true,
        min: (value: { min: number; max: number }) => Math.floor(value.min),
        max: (value: { min: number; max: number }) => Math.ceil(value.max),
        splitLine: { lineStyle: { color: gridColor } },
        axisLabel: { formatter: `{value} ${t('chart.tempUnit')}` },
        axisLine: { lineStyle: { color: '#ef4444' } }
      },
      {
        type: 'value',
        name: t('chart.humiUnit'),
        position: 'right',
        scale: true,
        min: (value: { min: number; max: number }) => Math.max(0, Math.floor(value.min - 2)),
        max: (value: { min: number; max: number }) => Math.min(100, Math.ceil(value.max + 2)),
        splitLine: { show: false },
        axisLabel: { formatter: `{value} ${t('chart.humiUnit')}` },
        axisLine: { lineStyle: { color: '#3b82f6' } }
      }
    ],
    series: [
      {
        name: t('chart.tempName'),
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: temps,
        itemStyle: { color: '#ef4444' },
        lineStyle: { width: 3 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(239, 68, 68, 0.3)' },
            { offset: 1, color: 'rgba(239, 68, 68, 0.0)' }
          ])
        }
      },
      {
        name: t('chart.humiName'),
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        showSymbol: false,
        data: humis,
        itemStyle: { color: '#3b82f6' },
        lineStyle: { width: 3 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(59, 130, 246, 0.3)' },
            { offset: 1, color: 'rgba(59, 130, 246, 0.0)' }
          ])
        }
      }
    ]
  }

  todayChartInstance.setOption(option)
}

// Render Recent 60 Days Chart
const renderRecentChart = (tempData: any[], humiData: any[]) => {
  if (!recentChartRef.value) return
  if (!recentChartInstance) {
    recentChartInstance = echarts.init(recentChartRef.value)
  }

  // Combine dates
  const dateMap = new Map()
  tempData.forEach((item: any) => {
    if (!dateMap.has(item.date)) dateMap.set(item.date, {})
    dateMap.get(item.date).maxTemp = item.max_temp
    dateMap.get(item.date).minTemp = item.min_temp
  })
  humiData.forEach((item: any) => {
    if (!dateMap.has(item.date)) dateMap.set(item.date, {})
    dateMap.get(item.date).maxHumi = item.max_humidity
    dateMap.get(item.date).minHumi = item.min_humidity
  })

  const sortedDates = Array.from(dateMap.keys()).sort()
  const dates = sortedDates.map(d => dayjs(d).format('MM-DD'))
  const maxTemps = sortedDates.map(d => dateMap.get(d).maxTemp ?? null)
  const minTemps = sortedDates.map(d => dateMap.get(d).minTemp ?? null)
  const maxHumis = sortedDates.map(d => dateMap.get(d).maxHumi ?? null)
  const minHumis = sortedDates.map(d => dateMap.get(d).minHumi ?? null)

  const textColor = isDark.value ? '#94a3b8' : '#64748b'
  const gridColor = isDark.value ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)'

  const option: echarts.EChartsOption = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: isDark.value ? '#1e293b' : '#ffffff',
      borderColor: isDark.value ? '#334155' : '#e2e8f0',
      textStyle: {
        color: isDark.value ? '#f1f5f9' : '#1e293b'
      }
    },
    legend: {
      data: [t('chart.maxTemp'), t('chart.minTemp'), t('chart.maxHumidity'), t('chart.minHumidity')],
      textStyle: { color: textColor },
      top: 0,
      itemWidth: 25,
      itemHeight: 12,
      itemGap: 15,
      selected: {
        [t('chart.maxHumidity')]: false,
        [t('chart.minHumidity')]: false
      }
    },
    grid: {
      top: 60,
      bottom: 30,
      left: 40,
      right: 40,
      containLabel: true
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dates,
      axisLine: { lineStyle: { color: textColor } },
      axisTick: { show: false }
    },
    yAxis: [
      {
        type: 'value',
        name: 'Temp (°C)',
        position: 'left',
        scale: true,
        min: (value: { min: number; max: number }) => Math.floor(value.min - 1),
        max: (value: { min: number; max: number }) => Math.ceil(value.max + 1),
        splitLine: { lineStyle: { color: gridColor } },
        axisLabel: { formatter: '{value}°C' },
        axisLine: { lineStyle: { color: '#f97316' } }
      },
      {
        type: 'value',
        name: 'Humi (%)',
        position: 'right',
        scale: true,
        min: (value: { min: number; max: number }) => Math.max(0, Math.floor(value.min - 2)),
        max: (value: { min: number; max: number }) => Math.min(100, Math.ceil(value.max + 2)),
        splitLine: { show: false },
        axisLabel: { formatter: '{value}%' },
        axisLine: { lineStyle: { color: '#06b6d4' } }
      }
    ],
    series: [
      {
        name: t('chart.maxTemp'),
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: maxTemps,
        itemStyle: { color: '#f97316' },
        lineStyle: { width: 2, type: 'solid' }
      },
      {
        name: t('chart.minTemp'),
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: minTemps,
        itemStyle: { color: '#fb923c' },
        lineStyle: { width: 2, type: 'dashed' }
      },
      {
        name: t('chart.maxHumidity'),
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        showSymbol: false,
        data: maxHumis,
        itemStyle: { color: '#06b6d4' },
        lineStyle: { width: 2, type: 'solid' }
      },
      {
        name: t('chart.minHumidity'),
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        showSymbol: false,
        data: minHumis,
        itemStyle: { color: '#67e8f9' },
        lineStyle: { width: 2, type: 'dashed' }
      }
    ]
  }

  recentChartInstance.setOption(option)
}

const updateChartsTheme = () => {
  if (todayChartInstance) {
    todayChartInstance.dispose()
    todayChartInstance = null
  }
  if (recentChartInstance) {
    recentChartInstance.dispose()
    recentChartInstance = null
  }
  fetchTodayData()
  fetchRecentData()
}

const refreshAll = async () => {
  loading.value = true
  await Promise.all([
    fetchCurrentData(),
    fetchTodayData(),
    fetchRecentData()
  ])
  setTimeout(() => {
    loading.value = false
  }, 500)
}

// Window resize handler
const handleResize = () => {
  todayChartInstance?.resize()
  recentChartInstance?.resize()
}

onMounted(() => {
  // Check system/saved theme
  const savedMode = localStorage.getItem('themeMode') || (localStorage.getItem('theme') ? (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light') : 'auto')
  applyTheme(savedMode)
  darkModeMediaQuery.addEventListener('change', handleSystemThemeChange)

  refreshAll()
  window.addEventListener('resize', handleResize)
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleDocumentKeydown)

  // Auto refresh every 5 mins
  timer = setInterval(() => {
    fetchCurrentData()
  }, 300000)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleDocumentKeydown)
  darkModeMediaQuery.removeEventListener('change', handleSystemThemeChange)
  if (timer) clearInterval(timer)
  todayChartInstance?.dispose()
  recentChartInstance?.dispose()
})
</script>

<template>
  <div class="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200 flex flex-col font-sans">
    <!-- Top Header -->
    <header class="sticky top-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-800 shadow-sm shadow-slate-100/50 dark:shadow-none">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-3 sm:py-0 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <img src="/icon.svg" alt="" class="w-9 h-9 shrink-0">
          <div class="min-w-0 hidden sm:block">
            <h1 class="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {{ t('title') }}
            </h1>
            <p class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock class="w-3.5 h-3.5 shrink-0" />
              <span class="truncate">{{ t('updated') }}: {{ lastUpdated }}</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 shrink-0">
          <!-- Language dropdown -->
          <div ref="langDropdownRef" class="relative">
            <button
              type="button"
              @click="langOpen = !langOpen; themeOpen = false"
              class="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors text-sm flex items-center gap-2 sm:min-w-[120px] justify-center sm:justify-between cursor-pointer"
              :aria-expanded="langOpen"
              aria-haspopup="listbox"
              :title="currentLanguageLabel"
            >
              <span class="flex items-center gap-2 min-w-0">
                <Languages class="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span class="truncate hidden sm:inline">{{ currentLanguageLabel }}</span>
              </span>
              <ChevronDown class="w-4 h-4 text-slate-400 transition-transform duration-200 hidden sm:block" :class="{ 'rotate-180': langOpen }" />
            </button>

            <transition name="dropdown">
              <div
                v-if="langOpen"
                class="absolute right-0 mt-2 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg shadow-slate-200/70 dark:shadow-black/25 p-1.5 z-20 origin-top-right"
                role="listbox"
              >
                <button
                  v-for="option in languageOptions"
                  :key="option.value"
                  type="button"
                  @click="selectLocale(option.value)"
                  class="w-full px-3 py-2 rounded-lg text-sm flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  :class="locale === option.value
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'"
                >
                  <span>{{ option.label }}</span>
                  <Check v-if="locale === option.value" class="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </button>
              </div>
            </transition>
          </div>

          <!-- Theme dropdown -->
          <div ref="themeDropdownRef" class="relative">
            <button
              type="button"
              @click="themeOpen = !themeOpen; langOpen = false"
              class="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors text-sm flex items-center gap-2 sm:min-w-[120px] justify-center sm:justify-between cursor-pointer"
              :aria-expanded="themeOpen"
              aria-haspopup="listbox"
              :title="currentThemeLabel"
            >
              <span class="flex items-center gap-2 min-w-0">
                <component
                  :is="currentThemeIcon"
                  class="w-4 h-4 shrink-0"
                  :class="{
                    'text-blue-500': themeMode === 'auto',
                    'text-amber-500': themeMode === 'light',
                    'text-indigo-400': themeMode === 'dark'
                  }"
                />
                <span class="truncate hidden sm:inline">{{ currentThemeLabel }}</span>
              </span>
              <ChevronDown class="w-4 h-4 text-slate-400 transition-transform duration-200 hidden sm:block" :class="{ 'rotate-180': themeOpen }" />
            </button>

            <transition name="dropdown">
              <div
                v-if="themeOpen"
                class="absolute right-0 mt-2 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg shadow-slate-200/70 dark:shadow-black/25 p-1.5 z-20 origin-top-right"
                role="listbox"
              >
                <button
                  v-for="option in themeOptions"
                  :key="option.value"
                  type="button"
                  @click="selectTheme(option.value)"
                  class="w-full px-3 py-2 rounded-lg text-sm flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  :class="themeMode === option.value
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'"
                >
                  <span class="flex items-center gap-2">
                    <component
                      :is="option.icon"
                      class="w-4 h-4"
                      :class="{
                        'text-blue-500': option.value === 'auto',
                        'text-amber-500': option.value === 'light',
                        'text-indigo-400': option.value === 'dark'
                      }"
                    />
                    <span>{{ option.label }}</span>
                  </span>
                  <Check v-if="themeMode === option.value" class="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </button>
              </div>
            </transition>
          </div>

          <button
            @click="refreshAll"
            class="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors flex items-center gap-2 text-sm font-medium cursor-pointer"
            :title="t('refresh')"
          >
            <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
            <span class="hidden sm:inline">{{ t('refresh') }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main Dashboard Content -->
    <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 sm:space-y-6">
      <!-- Mobile updated time (desktop shows it in header) -->
      <div class="sm:hidden flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
        <Clock class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ t('updated') }}: {{ lastUpdated }}</span>
      </div>
      
      <!-- Current & Today Extremes Cards Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        <!-- Current Temperature Card -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none">
          <div class="flex items-center justify-between mb-4">
            <span class="text-base font-bold text-slate-600 dark:text-slate-300">{{ t('currentTemp') }}</span>
            <div class="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-500 dark:text-red-400">
              <Thermometer class="w-5 h-5" />
            </div>
          </div>
          <div class="flex items-baseline gap-1.5">
            <span class="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {{ currentTemp !== null ? currentTemp : '--' }}
            </span>
            <span class="text-lg font-medium text-slate-500 dark:text-slate-400">°C</span>
          </div>
          <div class="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
            <span>{{ t('shtSensor') }}</span>
            <span class="inline-flex items-center text-emerald-600 dark:text-emerald-400 font-medium">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span> {{ t('live') }}
            </span>
          </div>
        </div>

        <!-- Current Humidity Card -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none">
          <div class="flex items-center justify-between mb-4">
            <span class="text-base font-bold text-slate-600 dark:text-slate-300">{{ t('currentHumidity') }}</span>
            <div class="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-500 dark:text-blue-400">
              <Droplets class="w-5 h-5" />
            </div>
          </div>
          <div class="flex items-baseline gap-1.5">
            <span class="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {{ currentHumidity !== null ? currentHumidity : '--' }}
            </span>
            <span class="text-lg font-medium text-slate-500 dark:text-slate-400">%</span>
          </div>
          <div class="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
            <span>{{ t('relativeHumidity') }}</span>
            <span class="inline-flex items-center text-emerald-600 dark:text-emerald-400 font-medium">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span> {{ t('live') }}
            </span>
          </div>
        </div>

        <!-- Today's Temperature Extremes -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none">
          <div class="flex items-center justify-between mb-4">
            <span class="text-base font-bold text-slate-600 dark:text-slate-300">{{ t('todayTemp') }}</span>
            <div class="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-500 dark:text-amber-400">
              <Sun class="w-5 h-5" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                <TrendingUp class="w-3.5 h-3.5 text-red-500" /> {{ t('max') }}
              </div>
              <div class="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {{ todayMaxTemp !== null ? todayMaxTemp : '--' }}<span class="text-sm font-normal text-slate-500 ml-0.5">°C</span>
              </div>
            </div>
            <div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                <TrendingDown class="w-3.5 h-3.5 text-blue-500" /> {{ t('min') }}
              </div>
              <div class="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {{ todayMinTemp !== null ? todayMinTemp : '--' }}<span class="text-sm font-normal text-slate-500 ml-0.5">°C</span>
              </div>
            </div>
          </div>
          <div class="mt-4 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
            {{ t('dailyPeak') }}
          </div>
        </div>

        <!-- Today's Humidity Extremes -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none">
          <div class="flex items-center justify-between mb-4">
            <span class="text-base font-bold text-slate-600 dark:text-slate-300">{{ t('todayHumidity') }}</span>
            <div class="p-2 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 text-cyan-500 dark:text-cyan-400">
              <Droplets class="w-5 h-5" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                <TrendingUp class="w-3.5 h-3.5 text-cyan-500" /> {{ t('max') }}
              </div>
              <div class="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {{ todayMaxHumidity !== null ? todayMaxHumidity : '--' }}<span class="text-sm font-normal text-slate-500 ml-0.5">%</span>
              </div>
            </div>
            <div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                <TrendingDown class="w-3.5 h-3.5 text-blue-400" /> {{ t('min') }}
              </div>
              <div class="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {{ todayMinHumidity !== null ? todayMinHumidity : '--' }}<span class="text-sm font-normal text-slate-500 ml-0.5">%</span>
              </div>
            </div>
          </div>
          <div class="mt-4 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
            {{ t('dailyMoisture') }}
          </div>
        </div>

      </div>

      <!-- Charts Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        <!-- Today's Trend Chart -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none flex flex-col">
          <div class="flex items-center justify-between mb-4 gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-500 shrink-0">
                <BarChart2 class="w-4 h-4" />
              </div>
              <h2 class="font-bold text-base text-slate-900 dark:text-slate-100 truncate">{{ t('todayCurve') }}</h2>
            </div>
            <span class="text-xs px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium shrink-0">
              {{ t('hours24') }}
            </span>
          </div>
          <div class="flex-1 w-full min-h-[300px]" ref="todayChartRef"></div>
        </div>

        <!-- Recent 60 Days Trend Chart -->
        <div class="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-100/60 dark:shadow-none flex flex-col">
          <div class="flex items-center justify-between mb-4 gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-500 shrink-0">
                <Calendar class="w-4 h-4" />
              </div>
              <h2 class="font-bold text-base text-slate-900 dark:text-slate-100 truncate">{{ t('recent60Days') }}</h2>
            </div>
            <span class="text-xs px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium shrink-0">
              {{ t('rangeMaxMin') }}
            </span>
          </div>
          <div class="flex-1 w-full min-h-[300px]" ref="recentChartRef"></div>
        </div>

      </div>

    </main>

    <!-- Footer -->
    <footer class="py-6 border-t border-slate-200 dark:border-slate-800/80 text-center text-xs text-slate-500 dark:text-slate-500">
      <p>{{ t('footerText') }}</p>
    </footer>
  </div>
</template>

<style scoped>
.dropdown-enter-active,
.dropdown-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
</style>
