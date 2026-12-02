export function lineChart(canvas, tooltip, announcement) {
  const chart = canvas.getContext('2d');
  let items = [], pointIndex = -1, geometry, format;
  const green = getComputedStyle(canvas).getPropertyValue('--green').trim() || '#005f6a', amber = '#a16b35';

  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height || !items.length) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    chart.setTransform(ratio, 0, 0, ratio, 0, 0);
    const left = 43, top = 15, right = width - 19, bottom = height - 27;
    const x = index => left + index * (right - left) / Math.max(1, items.length - 1);
    const values = items.flatMap(point => [point.value, point.prior]).filter(Number.isFinite);
    const max = format.max ?? Math.max(5, Math.ceil(Math.max(...values, 0) / 4 / 5) * 20);
    const y = value => bottom - value / max * (bottom - top);
    geometry = {width, left, right, x};
    chart.font = '12px "DM Sans", sans-serif';
    chart.textBaseline = 'middle';
    chart.lineWidth = 1;
    for (let tick = 0; tick <= 4; tick++) {
      const value = max * tick / 4;
      chart.beginPath();
      chart.strokeStyle = '#d6dfe4';
      chart.moveTo(left, y(value));
      chart.lineTo(right, y(value));
      chart.stroke();
      chart.textAlign = 'right';
      chart.fillStyle = '#4a5c64';
      chart.fillText(format.axis(value), left - 7, y(value));
    }
    const ticks = Math.min(width < 430 ? 4 : 7, items.length);
    chart.textBaseline = 'alphabetic';
    for (let step = 0; step < ticks; step++) {
      const index = ticks > 1 ? Math.round(step * (items.length - 1) / (ticks - 1)) : 0;
      chart.textAlign = step === 0 ? 'left' : step === ticks - 1 ? 'right' : 'center';
      chart.fillText(items[index].label, x(index), height - 6);
    }

    function series(key, color, dashed) {
      let segment = [];
      function plot() {
        if (!segment.length) return;
        if (!dashed && segment.length > 1) {
          const gradient = chart.createLinearGradient(0, top, 0, bottom);
          gradient.addColorStop(0, '#005f6a42');
          gradient.addColorStop(1, '#005f6a08');
          chart.beginPath();
          chart.moveTo(segment[0][0], bottom);
          for (const [px, py] of segment) chart.lineTo(px, py);
          chart.lineTo(segment.at(-1)[0], bottom);
          chart.closePath();
          chart.fillStyle = gradient;
          chart.fill();
        }
        chart.beginPath();
        chart.strokeStyle = color;
        chart.lineWidth = dashed ? 2 : 2.8;
        chart.setLineDash(dashed ? [6, 5] : []);
        segment.forEach(([px, py], index) => index ? chart.lineTo(px, py) : chart.moveTo(px, py));
        chart.stroke();
        chart.setLineDash([]);
        if (!dashed || segment.length === 1) {
          for (const [px, py] of segment) {
            chart.beginPath();
            chart.arc(px, py, items.length > 15 ? 2.7 : 3.6, 0, Math.PI * 2);
            chart.fillStyle = color;
            chart.fill();
          }
        }
        segment = [];
      }
      items.forEach((point, index) => {
        if (point[key] == null) plot();
        else segment.push([x(index), y(point[key])]);
      });
      plot();
    }

    series('value', green, false);
    series('prior', amber, true);
    if (!values.length) {
      chart.fillStyle = '#4a5c64';
      chart.textAlign = 'center';
      chart.fillText('No values in this window', (left + right) / 2, (top + bottom) / 2);
    }
    if (pointIndex >= 0) {
      const px = x(pointIndex);
      chart.beginPath();
      chart.strokeStyle = '#7d352e';
      chart.lineWidth = 1;
      chart.moveTo(px, top);
      chart.lineTo(px, bottom);
      chart.stroke();
    }
  }

  function inspect(index) {
    if (!items.length || !geometry) return;
    pointIndex = Math.max(0, Math.min(items.length - 1, index));
    draw();
    const point = items[pointIndex];
    const current = point.label + ' · ' + format.value(point.value) + ' (' + point.sample + ')';
    const earlier = point.priorLabel ? '\n' + point.priorLabel + ' · ' + format.value(point.prior) + ' (' + point.priorSample + ')' : '';
    tooltip.textContent = current + earlier;
    announcement.textContent = tooltip.textContent;
    tooltip.hidden = false;
    const px = geometry.x(pointIndex);
    tooltip.style.left = Math.max(0, Math.min(px + 9, geometry.width - tooltip.offsetWidth)) + 'px';
    tooltip.style.top = '3px';
  }

  function clear() {
    pointIndex = -1;
    tooltip.hidden = true;
    draw();
  }

  canvas.addEventListener('pointermove', event => {
    if (!geometry) return;
    const ratio = (event.offsetX - geometry.left) / (geometry.right - geometry.left);
    inspect(Math.round(ratio * (items.length - 1)));
  });
  canvas.addEventListener('pointerleave', clear);
  canvas.addEventListener('blur', clear);
  canvas.addEventListener('focus', () => { if (pointIndex < 0) inspect(0); });
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Escape') clear();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      inspect(pointIndex + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  new ResizeObserver(draw).observe(canvas);
  document.fonts.ready.then(draw);
  return (points, formatter) => {
    items = points;
    format = formatter;
    clear();
  };
}
