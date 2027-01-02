// The page scrolls as always. Only the camera follows it in a way of its own: nearly half of a way belongs to the visitor,
// then the camera goes on alone to the screen and stays there, and more scrolling lets it go to the open road again.
// Places are given in windows from the top of the page, goals and cameras as numbers of pictures.
export const block = 2; // a way and its stop
export const catchAt = 0.6; // from here on the next stop has the camera
export const opening = 0.35; // above this the way back leads to the first picture, and each place shows the same as on the way there
const letGo = 0.06;
const own = 0.46; // the share of the way that moves only with the visitor's scrolling
const near = 0.1; // the last tenth of a way takes the camera long, and the visitor thinks that it has arrived
export const lastWay = 0.8; // into the morning, all of it with the visitor's scrolling

export const lengthOf = stops => stops.length * block + lastWay;

// The way back is the same, so it matters from which of its two ends the camera comes.
// Answers with the goal for a place on the page and a camera.
export function startWay(stops, count) {
  let back = false;
  return (position, at) => {
    const n = Math.min(Math.max(0, Math.floor(position / block)), stops.length);
    const from = n ? stops[n - 1] : 0;
    const to = stops[n] ?? count - 1;
    const done = (at - from) / (to - from);
    if (done <= near || position < opening) back = false; else if (done >= 1 - near) back = true;
    const start = n ? letGo : back ? opening : 0;
    const end = n < stops.length ? catchAt : lastWay;
    const share = Math.min(1, Math.max(0, (position - n * block - start) / (end - start)));
    if (share === 0) return from;
    if (share === 1) return to;
    // A whole number, because the camera must not rest between two pictures: things near it would be seen twice.
    if (n === stops.length) return Math.round(from + (to - from) * share);
    return Math.round(back ? to - (to - from) * own * (1 - share) : from + (to - from) * own * share);
  };
}

// On the quick ride to a link no stop holds the camera: the road passes evenly.
export function passing(position, stops, count) {
  const marks = [[0, 0], ...stops.map((stop, n) => [n * block + catchAt + 0.37, stop]), [lengthOf(stops), count - 1]];
  const next = Math.max(1, marks.findIndex(([place]) => place >= position));
  const [[a, from], [b, to]] = [marks[next - 1], marks[next]];
  return position >= b ? count - 1 : from + (to - from) * Math.max(0, (position - a) / (b - a));
}

// The camera has weight: it starts softly, rides with a steady pace and comes to rest softly.
// Whoever scrolls farther than `far` is not kept waiting.
export function startCamera(pace, far = Infinity) {
  const camera = { at: 0, speed: 0, pace };
  camera.jump = goal => { camera.at = goal; camera.speed = 0; };
  // Answers whether it still moves. Seconds is the time since the last step.
  // In a hurry it follows closely.
  camera.step = (goal, seconds, hurry) => {
    const way = goal - camera.at;
    if (seconds > 0.5 || (Math.abs(way) < 0.04 && Math.abs(camera.speed) < 2)) { // the window was covered, or it is there
      camera.jump(goal);
      return false;
    }
    const most = hurry ? Infinity : camera.pace + Math.max(0, Math.abs(way) - far) * 1.6;
    const [pull, grip] = hurry ? [15, 60] : [3.6, 14.4]; // grip is four times pull: the quickest way to come to rest without swinging past
    for (let left = seconds; left > 0; left -= 0.008) { // small steps, so that it is the same on every screen
      const step = Math.min(left, 0.008);
      const wish = Math.min(most, Math.max(-most, (goal - camera.at) * pull));
      let change = (wish - camera.speed) * (1 - Math.exp(-step * grip));
      // It takes its time to get faster, but not to slow down or to turn round.
      if (change * wish > 0 && camera.speed * wish >= 0) change = Math.sign(change) * Math.min(Math.abs(change), most * 2 * step);
      camera.speed += change;
      camera.at += camera.speed * step;
    }
    return true;
  };
  return camera;
}
