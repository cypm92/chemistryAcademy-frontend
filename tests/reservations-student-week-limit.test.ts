// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ReservationsView from '../src/views/ReservationsView.vue'
import { api } from '../src/services/api'
import { session } from '../src/services/session'

vi.mock('../src/services/api', () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() }, errorMessage: () => 'Error de red' }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  // 2026-12-04 es un viernes; minDate = lunes 2026-11-30
  // mes actual = diciembre (11, índice)
  vi.setSystemTime(new Date('2026-12-04T06:00:00Z'))
  vi.mocked(api.get).mockResolvedValue({ data: [] } as any)
})

it('como alumno en la semana actual (minDate=2026-11-30), el botón ‹ está deshabilitado en la vista week', async () => {
  session.user = { role: 'student' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Verificar que estamos en vista week (es la vista por defecto)
  expect(wrapper.find('[aria-pressed="true"]').text()).toContain('Semana')
  
  // El botón ‹ debe estar deshabilitado en la semana actual
  const prevButton = wrapper.findAll('.calendar-nav')[0].element as HTMLButtonElement
  expect(prevButton.getAttribute('aria-label')).toBe('Periodo anterior')
  expect(prevButton.disabled).toBe(true)
  
  wrapper.unmount()
})

it('como alumno, en el mes actual (diciembre), el botón ‹ está deshabilitado en la vista month', async () => {
  session.user = { role: 'student' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista mes
  const monthButton = wrapper.findAll('.calendar-view-toggle button')[1]
  await monthButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // El botón ‹ debe estar deshabilitado en el mes actual
  const prevButton = wrapper.findAll('.calendar-nav')[0].element as HTMLButtonElement
  expect(prevButton.disabled).toBe(true)
  
  wrapper.unmount()
})

it('como alumno, días de semanas pasadas en rejilla diciembre están bloqueados (hoy=2026-12-16, minDate=2026-12-14)', async () => {
  // Cambiar fecha a 2026-12-16 (miércoles); minDate será 2026-12-14 (lunes)
  vi.setSystemTime(new Date('2026-12-16T06:00:00Z'))
  session.user = { role: 'student' } as any
  const pastEvent = {
    id: 1,
    starts_at: '2026-12-10T10:00:00Z',
    ends_at: '2026-12-10T10:30:00Z',
    status: 'confirmed' as const,
    subject: 'Clase pasada',
    admin_comment: '',
    user_id: 123,
    user_name: 'Alumno',
    is_mine: true,
  }
  vi.mocked(api.get).mockResolvedValue({ data: [pastEvent] } as any)
  const wrapper = mount(ReservationsView)
  await flushPromises()
  const monthButton = wrapper.findAll('.calendar-view-toggle button')[1]
  await monthButton.trigger('click')
  await wrapper.vm.$nextTick()
  const title = wrapper.find('.calendar-head h2')
  expect(title.text()).toContain('Diciembre')
  const dayButtons = wrapper.findAll('.month-day')
  for (let i = 1; i <= 13; i++) {
    const btn = dayButtons[i].element as HTMLButtonElement
    expect(btn.disabled).toBe(true, `Día ${i} debería estar disabled`)
    expect(dayButtons[i].classes()).toContain('locked', `Día ${i} debería tener clase locked`)
  }
  const day10Button = dayButtons[10]
  const day10Events = day10Button.findAll('.month-event')
  expect(day10Events.length).toBe(0, 'Día 10 no debe mostrar .month-event')
  const day12Button = dayButtons[12]
  const beforeClick = wrapper.find('.calendar-head h2').text()
  await day12Button.trigger('click')
  await wrapper.vm.$nextTick()
  const afterClick = wrapper.find('.calendar-head h2').text()
  expect(afterClick).toBe(beforeClick, 'Click en día 12 no debe cambiar el título')
  const day14Button = dayButtons[14].element as HTMLButtonElement
  expect(day14Button.disabled).toBe(false, 'Día 14 no debería estar disabled')
  expect(dayButtons[14].classes()).not.toContain('locked', 'Día 14 no debería tener clase locked')
  wrapper.unmount()
})

it('como alumno en la vista año, meses anteriores a actual (diciembre) están deshabilitados', async () => {
  session.user = { role: 'student' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista año
  const yearButton = wrapper.findAll('.calendar-view-toggle button')[2]
  await yearButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // Hoy = 2026-12-04, mes actual = diciembre (índice 11)
  // Meses antes de diciembre (enero-noviembre) deben estar deshabilitados
  const monthButtons = wrapper.findAll('.year-month')
  const octoberButton = monthButtons[9].element as HTMLButtonElement // Octubre (índice 9)
  const novemberButton = monthButtons[10].element as HTMLButtonElement // Noviembre (índice 10)
  const decemberButton = monthButtons[11].element as HTMLButtonElement // Diciembre (índice 11)
  
  expect(octoberButton.disabled).toBe(true)
  expect(novemberButton.disabled).toBe(true)
  expect(decemberButton.disabled).toBe(false)
  
  wrapper.unmount()
})

it('como alumno, en año actual, meses anteriores a diciembre no muestran recuento', async () => {
  session.user = { role: 'student' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista año
  const yearButton = wrapper.findAll('.calendar-view-toggle button')[2]
  await yearButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // Octubre (mes anterior a actual) debe no mostrar recuento de reservas (v-if oculto)
  const monthButtons = wrapper.findAll('.year-month')
  const octoberButton = monthButtons[9]
  const spans = octoberButton.findAll('span')
  
  // Para octubre (disabled), el span de recuento no debe existir (v-if lo ocultó)
  const recuentoSpan = spans.find(s => s.text().includes('reservas'))
  expect(recuentoSpan).toBeUndefined()
  
  wrapper.unmount()
})

it('como administrador, el botón ‹ está habilitado en la vista week', async () => {
  session.user = { role: 'admin' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // El botón ‹ debe estar habilitado para admin
  const prevButton = wrapper.findAll('.calendar-nav')[0].element as HTMLButtonElement
  expect(prevButton.disabled).toBe(false)
  
  wrapper.unmount()
})

it('como administrador puede navegar a mes anterior desde mes actual', async () => {
  session.user = { role: 'admin' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista mes
  const monthButton = wrapper.findAll('.calendar-view-toggle button')[1]
  await monthButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // El botón ‹ debe estar habilitado para admin (puede ir a noviembre)
  const prevButton = wrapper.findAll('.calendar-nav')[0].element as HTMLButtonElement
  expect(prevButton.disabled).toBe(false)
  
  wrapper.unmount()
})

it('como administrador puede navegar a año anterior desde año actual', async () => {
  session.user = { role: 'admin' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista año
  const yearButton = wrapper.findAll('.calendar-view-toggle button')[2]
  await yearButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // El botón ‹ debe estar habilitado para admin (puede ir a 2025)
  const prevButton = wrapper.findAll('.calendar-nav')[0].element as HTMLButtonElement
  expect(prevButton.disabled).toBe(false)
  
  wrapper.unmount()
})

it('como administrador, en mes actual puede navegar a cualquier día sin restricciones', async () => {
  session.user = { role: 'admin' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista mes
  const monthButton = wrapper.findAll('.calendar-view-toggle button')[1]
  await monthButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // Verificar que ningún día está deshabilitado
  const dayButtons = wrapper.findAll('.month-day')
  const disabledButtons = dayButtons.filter(btn => (btn.element as HTMLButtonElement).disabled)
  expect(disabledButtons.length).toBe(0)
  
  wrapper.unmount()
})

it('como administrador, en año actual, puede navegar a cualquier mes sin restricciones', async () => {
  session.user = { role: 'admin' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Cambiar a vista año
  const yearButton = wrapper.findAll('.calendar-view-toggle button')[2]
  await yearButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // Verificar que todos los meses están habilitados
  const monthButtons = wrapper.findAll('.year-month')
  const disabledMonths = monthButtons.filter(btn => (btn.element as HTMLButtonElement).disabled)
  expect(disabledMonths.length).toBe(0)
  
  wrapper.unmount()
})

it('cuando alumno está en semana del 30-nov (visible en rejilla diciembre) y cambia a Mes, ve diciembre no noviembre', async () => {
  session.user = { role: 'student' } as any
  const wrapper = mount(ReservationsView)
  await flushPromises()
  
  // Estamos en vista week por defecto (2026-12-04 viernes)
  expect(wrapper.find('[aria-pressed="true"]').text()).toContain('Semana')
  
  // Cambiar a vista mes
  const monthButton = wrapper.findAll('.calendar-view-toggle button')[1]
  await monthButton.trigger('click')
  await wrapper.vm.$nextTick()
  
  // El título debe mostrar "Diciembre 2026" (todayDate), no "Noviembre 2026" (minDate)
  const title = wrapper.find('.calendar-head h2')
  expect(title.text()).toContain('Diciembre')
  expect(title.text()).toContain('2026')
  
  // Verificar que los días tienen color definido (color:var(--ink))
  const monthDay = wrapper.find('.month-day')
  expect(monthDay.exists()).toBe(true)
  const styles = window.getComputedStyle(monthDay.element as HTMLElement)
  // color:var(--ink) debería resolver a un color real, no 'white'
  expect(styles.color).not.toBe('white')
  
  wrapper.unmount()
})
