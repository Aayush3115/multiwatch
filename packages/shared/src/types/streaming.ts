import type { Platform } from './platform.js';

export interface StreamerProfile {
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  channelUrl: string;
}

export interface FollowedChannel extends StreamerProfile {
  followedAt: string;
}

export interface LiveStream {
  id: string;
  platform: Platform;
  streamer: StreamerProfile;
  title: string;
  categoryId: string | null;
  categoryName: string | null;
  viewerCount: number;
  startedAt: string;
  language: string | null;
  thumbnailUrl: string | null;
  tags: string[];
  isMature: boolean;
}

export interface PaginationInfo {
  cursor: string | null;
  hasMore: boolean;
  total?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationInfo;
}

export interface PaginationQuery {
  limit?: number;
  cursor?: string;
  refresh?: boolean;
}

export interface SavedKickChannel {
  id: string;
  userId: string;
  streamerId: string | null;
  kickUsername: string;
  notes: string | null;
  profile: StreamerProfile | null;
  isLive: boolean;
  liveStream: LiveStream | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddKickChannelRequest {
  slug: string;
  notes?: string;
}
