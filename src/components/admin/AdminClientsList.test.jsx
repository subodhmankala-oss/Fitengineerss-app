// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AdminClientsList from './AdminClientsList';

describe('AdminClientsList component', () => {
  afterEach(cleanup);

  const mockClients = [
    {
      id: 'client-1',
      userName: 'Jaswanth Gone',
      email: 'gonejaswanth@gmail.com',
      userGoal: 'Fat Loss',
      coach_id: 'coach-1'
    },
    {
      id: 'client-2',
      userName: 'Subodh Guest',
      email: 'subodh.guest@gmail.com',
      userGoal: 'Muscle Building',
      coach_id: null
    }
  ];

  const mockCoaches = [
    {
      id: 'coach-1',
      name: 'Coach Ravi'
    }
  ];

  it('shows a founder-message reply on the matching client row only', () => {
    render(
      <AdminClientsList
        clients={mockClients}
        loadingClients={false}
        coachesList={mockCoaches}
        founderReplies={{ 'client-1': { reply: 'Sure', at: '2026-10-03T11:29:03Z' } }}
      />
    );
    expect(screen.getAllByText(/Replied:/)).toHaveLength(1);
    expect(screen.getByText(/Sure/)).toBeTruthy();
  });

  it('flags an unread reply, filters to it, and marks it read', () => {
    const onMark = vi.fn();
    render(
      <AdminClientsList
        clients={mockClients}
        loadingClients={false}
        coachesList={mockCoaches}
        founderReplies={{ 'client-1': { reply: 'Sure', at: '2026-10-03T11:29:03Z' } }}
        unreadReplyIds={new Set(['client-1'])}
        onMarkReplyRead={onMark}
        onMessageClient={() => {}}
      />
    );
    expect(screen.getByText(/1 new reply$/)).toBeTruthy();
    expect(screen.getByText(/New reply:/)).toBeTruthy();
    fireEvent.click(screen.getByText(/1 new reply$/));
    expect(screen.queryByText('Subodh Guest')).toBeNull();
    fireEvent.click(screen.getByText('Mark read'));
    expect(onMark).toHaveBeenCalledWith('client-1');
  });

  it('shows everyone again once the last unread reply is marked read', () => {
    const props = {
      clients: mockClients, loadingClients: false, coachesList: mockCoaches,
      founderReplies: { 'client-1': { reply: 'Sure', at: '2026-10-03T11:29:03Z' } }
    };
    const { rerender } = render(<AdminClientsList {...props} unreadReplyIds={new Set(['client-1'])} />);
    fireEvent.click(screen.getByText(/1 new reply$/));
    expect(screen.queryByText('Subodh Guest')).toBeNull();
    rerender(<AdminClientsList {...props} unreadReplyIds={new Set()} />);
    expect(screen.getByText('Subodh Guest')).toBeTruthy();
  });

  it('should render the list of clients correctly', () => {
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    // Verify header count
    expect(screen.getByText('2 clients')).toBeTruthy();

    // Verify details are rendered
    expect(screen.getByText('Jaswanth Gone')).toBeTruthy();
    expect(screen.getByText('gonejaswanth@gmail.com')).toBeTruthy();
    expect(screen.getAllByText('Fat Loss')[1]).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Coach Ravi' })).toBeTruthy(); // Resolved coach name!

    expect(screen.getByText('Subodh Guest')).toBeTruthy();
    expect(screen.getByText('subodh.guest@gmail.com')).toBeTruthy();
    expect(screen.getAllByText('Muscle Building')[1]).toBeTruthy();
    expect(screen.getAllByText('Self-guided')[0]).toBeTruthy();
  });

  it('shows the second goal on the goal chip when the client picked two', () => {
    render(
      <AdminClientsList
        clients={[{ id: 'c3', userName: 'Two Goals', email: 'two@x.com', userGoal: 'Fat Loss', userSecondaryGoal: 'Gut Health', coach_id: null }]}
        goalFilter="All"
        setGoalFilter={() => {}}
        loadingClients={false}
        coachesList={[]}
        onSelectCoachDetails={() => {}}
      />
    );
    expect(screen.getByText('Fat Loss + Gut Health')).toBeTruthy();
  });

  it('should trigger setGoalFilter when filter tag buttons are clicked', () => {
    const setGoalFilterSpy = vi.fn();
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={setGoalFilterSpy}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    const fatLossBtn = screen.getByRole('button', { name: 'Fat Loss' });
    fireEvent.click(fatLossBtn);

    expect(setGoalFilterSpy).toHaveBeenCalledTimes(1);
    expect(setGoalFilterSpy).toHaveBeenCalledWith('Fat Loss');
  });

  it('should trigger onSelectCoachDetails when attached coach pill is clicked', () => {
    const selectCoachSpy = vi.fn();
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={selectCoachSpy}
      />
    );

    const coachPill = screen.getByRole('button', { name: 'Coach Ravi' });
    fireEvent.click(coachPill);

    expect(selectCoachSpy).toHaveBeenCalledTimes(1);
    expect(selectCoachSpy).toHaveBeenCalledWith(mockCoaches[0]);
  });

  it('should toggle activityFilter when a summary tile is clicked', () => {
    const setActivityFilterSpy = vi.fn();
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        activityFilter={null}
        setActivityFilter={setActivityFilterSpy}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    const neverTile = screen.getByRole('button', { name: /Never logged in/ });
    fireEvent.click(neverTile);

    expect(setActivityFilterSpy).toHaveBeenCalledTimes(1);
    expect(setActivityFilterSpy).toHaveBeenCalledWith('never');
  });

  it('should un-set activityFilter when the active tile is clicked again', () => {
    const setActivityFilterSpy = vi.fn();
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        activityFilter="never"
        setActivityFilter={setActivityFilterSpy}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    const neverTile = screen.getByRole('button', { name: /Never logged in/ });
    fireEvent.click(neverTile);

    expect(setActivityFilterSpy).toHaveBeenCalledTimes(1);
    expect(setActivityFilterSpy).toHaveBeenCalledWith(null);
  });

  it('should filter the client list by activity status', () => {
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        activityFilter="never"
        setActivityFilter={() => {}}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    // Neither mock client has a last_login, so both fall under "never" and both should render.
    expect(screen.getByText('Jaswanth Gone')).toBeTruthy();
    expect(screen.getByText('Subodh Guest')).toBeTruthy();
  });

  it('should filter clients by the search box (name, email or coach) and clear it', () => {
    render(
      <AdminClientsList
        clients={mockClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        loadingClients={false}
        coachesList={mockCoaches}
        onSelectCoachDetails={() => {}}
      />
    );

    const input = screen.getByPlaceholderText(/Search clients/);

    fireEvent.change(input, { target: { value: 'guest@' } });
    expect(screen.queryByText('Jaswanth Gone')).toBeNull();
    expect(screen.getByText('Subodh Guest')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'ravi' } });
    expect(screen.getByText('Jaswanth Gone')).toBeTruthy();
    expect(screen.queryByText('Subodh Guest')).toBeNull();

    fireEvent.change(input, { target: { value: 'nobody' } });
    expect(screen.getByText('No Clients Found')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Clear search'));
    expect(screen.getByText('Jaswanth Gone')).toBeTruthy();
    expect(screen.getByText('Subodh Guest')).toBeTruthy();
  });

  describe('new sign-ups', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const signupClients = [
      { id: 'old', userName: 'Old Client', email: 'old@x.com', joined_at: new Date(Date.now() - 30 * DAY).toISOString() },
      { id: 'newest', userName: 'Newest Client', email: 'newest@x.com', joined_at: new Date(Date.now() - 1 * DAY).toISOString() },
      { id: 'undated', userName: 'Undated Client', email: 'undated@x.com' },
      { id: 'recent', userName: null, email: 'noname@x.com', joined_at: new Date(Date.now() - 3 * DAY).toISOString() }
    ];

    const renderList = (props = {}) => render(
      <AdminClientsList
        clients={signupClients}
        goalFilter="All"
        setGoalFilter={() => {}}
        loadingClients={false}
        coachesList={[]}
        onSelectCoachDetails={() => {}}
        {...props}
      />
    );

    it('lists newest sign-ups first, undated rows last', () => {
      renderList();
      const emails = screen.getAllByText(/@x\.com$/).map(el => el.textContent);
      expect(emails).toEqual(['newest@x.com', 'noname@x.com', 'old@x.com', 'undated@x.com']);
    });

    it('counts and badges clients who joined in the last 7 days', () => {
      renderList();
      const tile = screen.getByRole('button', { name: /New this week/ });
      expect(tile.textContent).toContain('2');
      expect(screen.getAllByText('NEW')).toHaveLength(2);
      expect(screen.getByText('No name yet')).toBeTruthy();
    });

    it('clicking the tile filters to new sign-ups, clicking again clears it', () => {
      const setActivityFilter = vi.fn();
      renderList({ setActivityFilter });
      fireEvent.click(screen.getByText('New this week'));
      expect(setActivityFilter).toHaveBeenCalledWith('new');
      cleanup();

      renderList({ activityFilter: 'new', setActivityFilter });
      expect(screen.getByText('newest@x.com')).toBeTruthy();
      expect(screen.getByText('noname@x.com')).toBeTruthy();
      expect(screen.queryByText('old@x.com')).toBeNull();
      expect(screen.queryByText('undated@x.com')).toBeNull();
      fireEvent.click(screen.getByText('New this week'));
      expect(setActivityFilter).toHaveBeenLastCalledWith(null);
    });
  });

  describe('activity boxes', () => {
    const ago = (d) => new Date(Date.now() - d * 24 * 60 * 60 * 1000 - 60000).toISOString();
    const people = [0, 2, 3, 5, 6, 40].map(d => ({ id: `d${d}`, userName: `Away ${d}`, email: `d${d}@x.com`, last_login: ago(d), joined_at: ago(100 - d) }));
    const renderList = (activityFilter) => render(
      <AdminClientsList clients={people} activityFilter={activityFilter} setActivityFilter={() => {}} setGoalFilter={() => {}} coachesList={[]} />
    );
    const names = () => screen.getAllByText(/^d\d+@x\.com$/).map(el => el.textContent);

    it('counts 0-2 days as active, 3-5 as slipping, 6+ as gone quiet', () => {
      renderList(null);
      expect(screen.getByRole('button', { name: /Active recently/ }).textContent).toMatch(/^2/);
      expect(screen.getByRole('button', { name: /Slipping away/ }).textContent).toMatch(/^2/);
      expect(screen.getByRole('button', { name: /Gone quiet/ }).textContent).toMatch(/^2/);
    });

    it('lists the longest away first and offers the WhatsApp bar', () => {
      renderList('slipping');
      expect(names()).toEqual(['d5@x.com', 'd3@x.com']);
      expect(screen.getByText('WhatsApp these clients')).toBeTruthy();
      cleanup();
      renderList('active');
      expect(screen.queryByText('WhatsApp these clients')).toBeNull();
    });
  });
});
