const EventEmitter = require('events');

const orderEventBus = new EventEmitter();
orderEventBus.setMaxListeners(100);

function emitOrderUpdate(order) {
  if (!order) return;
  orderEventBus.emit('order:updated', order);
}

module.exports = {
  orderEventBus,
  emitOrderUpdate,
};
