import { describe, expect, it } from 'vitest';
import { isSafeImageDataUrl, parseMediaUrl } from '../lib/mediaParser';
import { detectTrafficVoteChanges, groupTrafficVoters } from '../lib/trafficLightDiff';
import { appendPointIfFarEnough, normalizePoint, upsertStroke } from '../lib/whiteboardEngine';
import {
  clearLocalSyncMemoryForTests,
  createLocalControllerSync,
  createLocalStageSync,
  createLocalStudentSync,
} from '../services/sync/localSyncAdapter';
import type { AttendanceDoc, TrafficLightStats, TrafficLightVote } from '../types';

describe('mediaParser', () => {
  it('parses YouTube, Google Slides, Canva, PowerPoint Online, and HTTPS images safely', () => {
    const yt = parseMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt.ok).toBe(true);
    if (yt.ok) {
      expect(yt.mediaType).toBe('youtube');
      expect(yt.videoId).toBe('dQw4w9WgXcQ');
      expect(yt.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0');
    }

    const ytShort = parseMediaUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(ytShort.ok).toBe(true);

    const gSlides = parseMediaUrl('https://docs.google.com/presentation/d/1AbCdEfGhI_jkLmN/edit#slide=id.p1');
    expect(gSlides.ok).toBe(true);
    if (gSlides.ok) {
      expect(gSlides.mediaType).toBe('embed');
      expect(gSlides.embedUrl).toContain('https://docs.google.com/presentation/d/1AbCdEfGhI_jkLmN/embed');
    }

    const canva = parseMediaUrl('https://www.canva.com/design/DAGabcdef12/view');
    expect(canva.ok).toBe(true);
    if (canva.ok) {
      expect(canva.mediaType).toBe('embed');
      expect(canva.embedUrl).toContain('?embed');
    }

    const office = parseMediaUrl('https://onedrive.live.com/embed?resid=12345');
    expect(office.ok).toBe(true);

    const img = parseMediaUrl('https://cdn.example.com/diagram.png');
    expect(img.ok).toBe(true);
    if (img.ok) expect(img.mediaType).toBe('image');
  });

  it('rejects javascript:, data:, http:, and untrusted domains', () => {
    expect(parseMediaUrl('javascript:alert(1)').ok).toBe(false);
    expect(parseMediaUrl('data:text/html,<script>alert(1)</script>').ok).toBe(false);
    expect(parseMediaUrl('http://youtube.com/watch?v=dQw4w9WgXcQ').ok).toBe(false);
    expect(parseMediaUrl('https://evil.example.com/embed').ok).toBe(false);

    expect(isSafeImageDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });
});

describe('whiteboardEngine', () => {
  it('normalizes pointer coordinates and decimates closely spaced points', () => {
    expect(normalizePoint(150, 50, { left: 100, top: 0, width: 200, height: 100 })).toEqual([
      0.25, 0.5,
    ]);
    expect(normalizePoint(999, -20, { left: 0, top: 0, width: 100, height: 100 })).toEqual([
      1, 0,
    ]);

    let pts = appendPointIfFarEnough([], [0.1, 0.1]);
    pts = appendPointIfFarEnough(pts, [0.101, 0.101]); // too close -> skipped
    expect(pts).toHaveLength(1);
    pts = appendPointIfFarEnough(pts, [0.2, 0.2]);
    expect(pts).toHaveLength(2);
  });

  it('replaces active shape stroke by id during live mouse drag instead of stacking duplicates', () => {
    let list = upsertStroke([], {
      id: 'shape-1',
      tool: 'rect',
      color: '#22d3ee',
      width: 4,
      points: [
        [0.1, 0.1],
        [0.2, 0.2],
      ],
    });
    list = upsertStroke(list, {
      id: 'shape-1',
      tool: 'rect',
      color: '#22d3ee',
      width: 4,
      points: [
        [0.1, 0.1],
        [0.4, 0.5],
      ],
    });
    list = upsertStroke(list, {
      id: 'shape-1',
      tool: 'rect',
      color: '#22d3ee',
      width: 4,
      points: [
        [0.1, 0.1],
        [0.7, 0.8],
      ],
    });
    expect(list).toHaveLength(1);
    expect(list[0].points[1]).toEqual([0.7, 0.8]);
  });
});

describe('trafficLightDiff & role isolation', () => {
  const attendance: AttendanceDoc[] = [
    { sid: 'stu-1', no: '1', nickname: 'กอร์', joinedAt: 1000, status: 'present' },
    { sid: 'stu-2', no: '2', nickname: 'มะลิ', joinedAt: 1010, status: 'present' },
  ];

  it('groups voters by understanding level and emits toasts only on new/changed votes', () => {
    const prev = new Map<string, TrafficLightVote>();
    const step1 = detectTrafficVoteChanges(
      prev,
      [{ sid: 'stu-1', vote: 'green', ts: 2000 }],
      attendance,
    );
    expect(step1.events).toHaveLength(1);
    expect(step1.events[0]).toMatchObject({
      no: '1',
      nickname: 'กอร์',
      prevVote: null,
      nextVote: 'green',
    });

    // Same vote again -> 0 toast events
    const step2 = detectTrafficVoteChanges(
      step1.nextMap,
      [{ sid: 'stu-1', vote: 'green', ts: 2000 }],
      attendance,
    );
    expect(step2.events).toHaveLength(0);

    // Student changes green -> yellow + new red vote
    const step3 = detectTrafficVoteChanges(
      step2.nextMap,
      [
        { sid: 'stu-1', vote: 'yellow', ts: 3000 },
        { sid: 'stu-2', vote: 'red', ts: 3100 },
      ],
      attendance,
    );
    expect(step3.events).toHaveLength(2);
    expect(step3.events[0]).toMatchObject({
      nickname: 'มะลิ',
      prevVote: null,
      nextVote: 'red',
    });
    expect(step3.events[1]).toMatchObject({
      nickname: 'กอร์',
      prevVote: 'green',
      nextVote: 'yellow',
    });

    const grouped = groupTrafficVoters(
      [
        { sid: 'stu-1', vote: 'yellow', ts: 3000 },
        { sid: 'stu-2', vote: 'red', ts: 3100 },
      ],
      attendance,
    );
    expect(grouped.yellow).toHaveLength(1);
    expect(grouped.red).toHaveLength(1);
    expect(grouped.green).toHaveLength(0);
  });

  it('provides Traffic Light voters to Controller while keeping Stage strictly Read-Only without voters', async () => {
    clearLocalSyncMemoryForTests();
    const controller = createLocalControllerSync();
    const stage = createLocalStageSync();
    const student = createLocalStudentSync();

    await controller.createOrResumeSession({ pin: '8821', title: 'TV Class' });
    await student.joinSession('8821', { sid: 'stu-1', no: '1', nickname: 'กอร์' });

    let latestStats: TrafficLightStats | null = null;
    const unsub = controller.subscribeTrafficLight('8821', 0, (s) => {
      latestStats = s;
    });

    await student.submitTrafficLight('8821', 'stu-1', 'yellow', 0);
    expect(latestStats).toMatchObject({
      yellow: 1,
      total: 1,
      voters: [{ sid: 'stu-1', vote: 'yellow' }],
    });

    // Stage has zero access to subscribeTrafficLight or voters
    expect('subscribeTrafficLight' in stage).toBe(false);
    unsub();
  });
});
