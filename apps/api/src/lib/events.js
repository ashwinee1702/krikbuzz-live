import { EventEmitter } from 'node:events';
import { redis } from './redis.js';

/**
 * In-process event bus. Services publish after their DB transaction commits; the WebSocket
 * hub subscribes. With REDIS_URL set, events are also relayed to other instances.
 */
const bus = new EventEmitter();

bus.setMaxListeners(50);

// Local delivery first; other instances are told through Redis. PostgreSQL stays authoritative.
export const publishBall = (ball) => {
  bus.emit('ball', ball);
  void redis.publish('ball', { matchId: ball.matchId, seq: ball.seq });
};
export const publishChat = (message) => {
  bus.emit('chat', message);
  void redis.publish('chat', message);
};

redis.onRemote((type, payload) => {
  if (type === 'ball' || type === 'chat') bus.emit(type, payload);
});

export const onBall = (fn) => {
  bus.on('ball', fn);
  return () => bus.off('ball', fn);
};

export const onChat = (fn) => {
  bus.on('chat', fn);
  return () => bus.off('chat', fn);
};
