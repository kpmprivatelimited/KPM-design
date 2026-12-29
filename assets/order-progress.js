(() => {
  'use strict';
  const names = {
    requested: 'Order placed', accepted: 'Confirmed', packed: 'Packed',
    shipped: 'Dispatched', delivered: 'Delivered', return_requested: 'Return requested',
    returned: 'Refund processing', refunded: 'Refund completed',
    cancelled: 'Cancelled', rejected: 'Rejected', return_declined: 'Return declined'
  };
  const label = key => Object.hasOwn(names, key) ? names[key] : String(key || 'Unknown').replaceAll('_', ' ');
  const delivery = ['requested', 'accepted', 'shipped', 'delivered'];
  const returns = ['return_requested', 'returned', 'refunded'];
  const zone = 'Asia/Kolkata';
  const day = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:zone});
  const clock = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', hour12:true, timeZone:zone});

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function timestamp(raw) {
    if (!raw) return null;
    const source = String(raw).replace(' ', 'T');
    const date = new Date(/(Z|[+-]\d\d:\d\d)$/i.test(source) ? source : source + 'Z');
    if (!Number.isFinite(date.getTime())) return null;
    const time = element('time', 'kp-time');
    time.dateTime = date.toISOString();
    time.append(element('span', '', day.format(date)), ' ', element('span', '', clock.format(date).toLowerCase()));
    return time;
  }
  function history(order) {
    if (Array.isArray(order.statusHistory)) return order.statusHistory;
    // Older API responses provide the same events as a chronological string.
    return (order.timeline || '').split(' / ').filter(Boolean).map(entry => {
      const [status, at] = entry.split(' · ');
      return {status, at};
    });
  }
  function flow(order) {
    const times = new Map([['requested', order.createdAt]]);
    for (const event of history(order)) {
      // Declining a return restores "delivered" without changing the original delivery time.
      const declined = event.status === 'delivered' &&
        (event.from === 'return_requested' || times.has('return_requested'));
      times.set(declined ? 'return_declined' : event.status, event.at);
    }
    let current = order.status;
    let steps = [...delivery];
    if (current === 'cancelled' || current === 'rejected') {
      steps = ['requested', ...(times.has('accepted') ? ['accepted'] : []), current];
    } else if (current === 'delivered' && (times.has('return_requested') || times.has('return_declined') || order.returnReason)) {
      current = 'return_declined';
      steps.push('return_requested', current);
    } else if (returns.includes(current)) {
      steps.push(...returns);
    } else if (current === 'packed') {
      // Packing is an intermediate update between confirmation and dispatch.
      current = 'accepted';
    } else if (!delivery.includes(current)) {
      steps = ['requested', current];
    }
    return {steps, current, times};
  }
  function render(order) {
    const {steps, current, times} = flow(order);
    const root = element('div', 'kpm-progress');
    const head = element('div', 'kp-heading');
    head.append(element('b', '', 'Order progress'), element('span', '', 'Times in IST'));
    const list = element('ol', 'kp-steps');
    list.setAttribute('aria-label', 'Order progress');
    const active = steps.indexOf(current);
    steps.forEach((key, i) => {
      const pending = i > active;
      const stopped = ['cancelled', 'rejected', 'return_declined'].includes(key);
      const step = element('li', 'kp-step');
      step.dataset.stage = key;
      step.dataset.state = pending ? 'pending' : stopped ? 'stopped' : 'reached';
      if (i === active) step.setAttribute('aria-current', 'step');
      const dot = element('span', 'kp-dot', pending ? '' : stopped ? '×' : key === 'delivered' ? '🏠' : '✓');
      dot.setAttribute('aria-hidden', 'true');
      const title = element('strong', 'kp-label', label(key));
      step.append(dot, title);
      const time = pending ? null : timestamp(times.get(key));
      if (time) step.append(time);
      else if (pending) step.append(element('span', 'kp-pending', 'Pending'));
      list.append(step);
    });
    root.append(head, list);
    const packed = timestamp(times.get('packed'));
    if (packed || order.status === 'packed') {
      const note = element('div', 'kp-note', order.status === 'packed' ? 'Packed and awaiting dispatch' : 'Packed');
      if (packed) note.append(' · ', packed);
      root.append(note);
    }
    if (order.status === 'returned') {
      root.append(element('div', 'kp-note', 'Return received. Awaiting refund confirmation.'));
    }
    return root;
  }
  // The reference V4 compact journey shows five distinct stages. A legacy
  // order may skip packing; never infer that intermediate event from dispatch.
  function renderMini(order) {
    const stages = [['requested','Placed','ShoppingBag'],['accepted','Accepted','CircleCheck'],['packed','Packed','Package'],['shipped','Shipped','Truck'],['delivered','Delivered','CircleCheck']];
    const events = new Set(history(order).map(event=>event.status));
    const status=order.status, terminal=['return_requested','returned','refunded','cancelled','rejected','return_declined'].includes(status);
    const index=stages.findIndex(([key])=>key===status);
    const highest=returns.includes(status)||status==='return_declined'?4:Math.max(0,index,...stages.map(([key],i)=>events.has(key)?i:-1));
    const packed=status==='packed'||events.has('packed');
    const mini=element('ol','kv3-mini-timeline');
    mini.setAttribute('aria-label','Order delivery progress');
    stages.forEach(([key,title,iconName],i)=>{
      const unrecorded=key==='packed'&&!packed&&highest>i;
      const reached=i<=highest&&!unrecorded;
      const li=element('li',unrecorded?'unrecorded':reached?'reached':'pending');
      li.dataset.stage=key;
      if(!terminal&&i===index)li.setAttribute('aria-current','step');
      const dot=element('span','kv3-mini-dot'), icon=window.KPMAccountFidelity?.icon(unrecorded?'Package':reached&&i<highest?'CircleCheck':iconName);
      if(icon)dot.append(icon);
      dot.setAttribute('aria-hidden','true');
      li.append(dot,element('b','',title));
      if(unrecorded)li.append(element('small','kv3-mini-unrecorded','Not recorded'));
      mini.append(li);
    });
    return mini;
  }
  window.KPMOrderProgress = {label, render, renderMini};
})();
