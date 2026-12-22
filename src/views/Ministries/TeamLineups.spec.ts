import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import TeamLineups from './TeamLineups.vue'
import { axios } from '@/axios'

vi.mock('@/axios', () => ({
  axios: { post: vi.fn(), put: vi.fn(), get: vi.fn().mockResolvedValue({ data: { busy: [], absent: [] } }) },
}))

it('reviews a cross-team replacement and keeps the accepted guitarist', async () => {
  const seats = [
    { position: 'Piano', personId: 1 },
    { position: 'Guitar', personId: 2 },
  ]
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      roster: {
        ministryType: 'worship',
        ministryName: 'Music',
        canEdit: true,
        slots: [],
        people: ['Sarah', 'Peter', 'James'].map((name, i) => ({ id: i + 1, name })),
        teams: [
          { id: 99, name: 'All Worship', rosterable: false, members: [1, 2, 3] },
          { id: 1, name: 'Team A', members: [1, 2] },
          { id: 2, name: 'Team B', members: [3] },
        ],
        settings: {
          revision: 1,
          templates: [{ team: 1, seats }],
          duties: [],
          positions: [
            { name: 'Piano', people: [1, 3] },
            { name: 'Guitar', people: [2] },
          ],
        },
        services: [
          {
            seriesId: 8,
            originalDate: '2027-01-10',
            date: '2027-01-10',
            time: null,
            title: 'Sunday',
            status: 'scheduled',
          },
        ],
        lineups: [
          {
            id: 9,
            series: 8,
            day: '2027-01-10',
            revision: 4,
            team: 1,
            liveTeam: 1,
            draft: false,
            seats,
            live: [
              { ...seats[0], assignment: 10, response: 'declined' },
              { ...seats[1], assignment: 11, response: 'accepted' },
            ],
          },
        ],
      },
    },
  })
  const click = (text: string) =>
    view
      .findAll('button')
      .find((b) => b.text() === text)!
      .trigger('click')
  const roster = view.props('roster')
  const line = roster.lineups![0]!
  const live = line.live.map((s) => ({ ...s, response: 'accepted' as const, unavailable: s.personId === 1 }))
  await view.setProps({ roster: { ...roster, lineups: [{ ...line, live }] } })
  expect(view.text()).toContain('1 of 2 confirmed')
  expect(view.text()).toContain('Piano unavailable')
  await view.setProps({ roster })
  await click('Find replacement')
  expect(view.text()).toContain('James · Team B')
  expect(view.find('select[aria-label="Guitar"]').exists()).toBe(false)
  await view.get('input[type="search"]').setValue('jame')
  const results = view.findAll('button').filter((b) => b.text().includes('Team B'))
  expect(results).toHaveLength(1)
  await results[0]!.trigger('click')
  await click('Review changes')
  expect(view.text()).toContain('Invite James')
  expect(view.text()).toContain('1 unchanged')
  expect(axios.put).not.toHaveBeenCalled()
  vi.mocked(axios.put).mockResolvedValue({ data: { id: 9 } })
  await click('Publish line-up')
  await flushPromises()
  expect(axios.put).toHaveBeenCalledWith(
    '/ministry-rosters/7/lineups/8/2027-01-10',
    expect.objectContaining({
      team: 1,
      revision: 4,
      publish: true,
      seats: [{ position: 'Piano', personId: 3 }, seats[1]],
    }),
  )
})

it('reuses positions without carrying across people and learns the new member’s position', async () => {
  const settings = {
    revision: 1,
    duties: [],
    positions: [{ name: 'Piano', people: [1] }],
    templates: [{ team: 1, seats: [{ position: 'Piano', personId: 1 }] }],
  }
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      openSetup: true,
      roster: {
        ministryType: 'worship',
        ministryName: 'Worship',
        canEdit: true,
        slots: [],
        services: [],
        people: [
          { id: 1, name: 'Sarah' },
          { id: 2, name: 'James' },
        ],
        teams: [
          { id: 1, name: 'Team A', members: [1] },
          { id: 2, name: 'Team B', members: [2] },
        ],
        settings,
      },
    },
  })
  await view.get('[aria-label="Edit line-up for Team B"]').trigger('click')
  await view
    .findAll('button')
    .find((b) => b.text() === 'Copy positions from Team A')!
    .trigger('click')
  const piano = view.get('select[aria-label="Piano"]')
  expect((piano.element as HTMLSelectElement).selectedIndex).toBe(0)
  await piano.setValue('2')
  vi.mocked(axios.put).mockResolvedValue({ data: settings })
  await view
    .findAll('button')
    .find((b) => b.text() === 'Save changes')!
    .trigger('click')
  expect(axios.put).toHaveBeenCalledWith('/ministry-rosters/7/settings', {
    ...settings,
    positions: [{ name: 'Piano', people: [1, 2] }],
    templates: [...settings.templates, { team: 2, seats: [{ position: 'Piano', personId: 2 }] }],
  })
})

it('excludes a container group even when it still has a saved usual line-up', async () => {
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      roster: {
        ministryType: 'worship',
        ministryName: 'Music',
        canEdit: true,
        people: [{ id: 1, name: 'Sam' }],
        teams: [
          { id: 1, name: 'Team A', rosterable: true, members: [1] },
          { id: 2, name: 'Full Worship', rosterable: false, members: [1] },
        ],
        settings: {
          revision: 0,
          duties: [],
          positions: [{ name: 'Piano', people: [1] }],
          templates: [1, 2].map((team) => ({ team, seats: [{ position: 'Piano', personId: 1 }] })),
        },
        services: [
          {
            seriesId: 8,
            originalDate: '2027-01-10',
            date: '2027-01-10',
            time: null,
            title: 'Sunday',
            status: 'scheduled',
          },
        ],
        slots: [],
      },
    },
  })
  const picker = view.get('select[aria-label="Team for 2027-01-10"]')
  expect(picker.text()).toContain('Team A')
  expect(picker.text()).not.toContain('Full Worship')
  expect(view.text()).not.toContain('Rotate teams')
  view.unmount()
})

it('keeps the add-team action after the original team is removed and checks double duties in bulk', async () => {
  const seats = [
    { position: 'Piano', personId: 1 },
    { position: 'Vocals', personId: 1 },
  ]
  const line = {
    team: 1,
    liveTeam: 1,
    series: 8,
    id: 4,
    day: '2027-01-10',
    draft: true,
    revision: 1,
    slot: 2,
    seats,
    live: [],
  }
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      roster: {
        ministryType: 'worship',
        ministryName: 'Worship',
        canEdit: true,
        slots: [],
        people: [{ id: 1, name: 'Sam' }],
        teams: [
          { id: 1, name: 'Team A', members: [1] },
          { id: 2, name: 'Team B', members: [2] },
        ],
        settings: {
          revision: 1,
          templates: [
            { team: 1, seats },
            { team: 2, seats: [{ position: 'Piano', personId: 2 }] },
          ],
          duties: [],
          positions: [],
        },
        services: [
          {
            seriesId: 8,
            originalDate: line.day,
            date: line.day,
            time: null,
            title: 'Sunday',
            status: 'scheduled',
          },
        ],
        lineups: [line],
      },
    },
  })
  expect(view.text()).toContain('Add another team')
  vi.mocked(axios.post)
    .mockResolvedValueOnce({ data: [{ id: 4, busy: [], absent: [] }] })
    .mockResolvedValueOnce({ data: [{ ...line, draft: false }] })
  const button = (t: string) => view.findAll('button').find((b) => b.text().startsWith(t))!
  await button('Review drafts').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Multiple positions')
  expect(button('Publish').attributes('disabled')).toBeUndefined()
  await button('Publish').trigger('click')
  expect(axios.post).toHaveBeenLastCalledWith('/ministry-rosters/7/lineups/batch', [
    expect.objectContaining({ publish: true }),
  ])
})

it('enables a team and edits the usual line-up in one save without leaving the roster', async () => {
  const settings = { revision: 1, templates: [], positions: [], duties: [] }
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      openSetup: true,
      tabbed: true,
      roster: {
        ministryType: 'worship',
        ministryName: 'Worship',
        canEdit: true,
        services: [],
        slots: [],
        settings,
        teams: [{ id: 3, name: 'Team C', members: [4], rosterable: false }],
        people: [{ id: 4, name: 'James' }],
      },
    },
  })
  expect(view.text()).not.toMatch(/Group settings|Event requirements/)
  const toggle = view.get('[role=switch]')
  expect(toggle.attributes('aria-checked')).toBe('false')
  await toggle.trigger('click')
  expect(toggle.attributes('aria-checked')).toBe('true')
  const button = (text: string) => view.findAll('button').find((b) => b.text() === text)!
  await button('+ Piano').trigger('click')
  await view.get('[aria-label="Piano"]').setValue('4')
  vi.mocked(axios.put).mockResolvedValue({ data: { ...settings, revision: 2 } })
  await button('Save changes').trigger('click')
  await flushPromises()
  expect(axios.put).toHaveBeenLastCalledWith(
    '/ministry-rosters/7/settings',
    expect.objectContaining({
      teamChanges: [{ id: 3, rosterable: true }],
      templates: [{ team: 3, seats: [{ position: 'Piano', personId: 4 }] }],
    }),
  )
  expect(view.emitted('saved')![0]![0]).toMatchObject({ teams: [{ id: 3, rosterable: true }] })
})

it('only follows up on missing replies for active accounts in the published line-up', async () => {
  const seats = [{ position: 'Keys', personId: 1 }, { position: 'Bass', personId: 2 }]
  const day = '2027-01-10'
  const view = mount(TeamLineups, { props: {
    ministry: '7',
    roster: {
      ministryType: 'worship', ministryName: 'Music', canEdit: true, slots: [],
      people: [{ id: 1, name: 'Alex' }, { id: 2, name: 'Jordan' }],
      teams: [{ id: 1, name: 'Team A', members: [1, 2] }],
      settings: {
        revision: 1, templates: [{ team: 1, seats }], duties: [],
        positions: seats.map(s => ({ name: s.position, people: [s.personId] })),
      },
      services: [{ seriesId: 8, originalDate: day, date: day, time: null, title: 'Sunday', status: 'scheduled' }],
      lineups: [{
        id: 9, series: 8, day, revision: 4, team: 1, liveTeam: 1, draft: false, seats,
        live: seats.map(s => ({ ...s, assignment: s.personId, response: null,
          responseExpected: s.personId === 2, delivery: s.personId === 1 ? 'failed' : 'email' })),
      }],
    },
  } })
  expect(view.text()).toContain('0 of 1 confirmed · 1 optional')
  expect(view.text()).not.toContain('invitation not delivered')
  await view.findAll('button').find(b => b.text() === 'View positions')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Reply optional')
  expect(view.text()).toContain('Awaiting reply')
  expect(view.text()).not.toContain('Retry invitation')
  expect(view.text()).toContain('Send reminder')
})
