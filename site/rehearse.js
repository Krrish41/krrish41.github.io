// The first time that a browser draws something in a new way, such as a mask or a dashed line, it stops for a moment
// to prepare the graphics card. In the middle of a ride everybody sees that. So it happens before, while the page stands still:
// a copy of the map and of the last scene is drawn at the opening, a part after the other, too faint to be seen.
const dot = 'data:image/gif;base64,R0lGODlhAQABAPAAAP///wAAACwAAAAAAQABAAACAkQBADs=';
const pause = time => new Promise(done => setTimeout(done, time));

export async function rehearse(sections, signal) {
  await pause(700);
  if (signal.aborted) return;
  const box = document.createElement('div');
  box.className = 'rehearsal';
  box.inert = true;
  box.setAttribute('aria-hidden', 'true');
  document.body.append(box);
  rehearsal: for (const section of sections) {
    const isNeeded = () => !signal.aborted && section.getBoundingClientRect().top > innerHeight; // not for somebody who sees the real one already
    if (!isNeeded()) continue;
    // In a template the browser loads nothing. A direct copy would fetch every picture of the map.
    const draft = document.createElement('template');
    draft.innerHTML = section.outerHTML;
    const copy = draft.content.firstElementChild;
    copy.removeAttribute('style');
    copy.toggleAttribute('data-near', true);
    copy.querySelectorAll('video, .play').forEach(part => part.remove());
    copy.querySelectorAll('img').forEach(picture => { picture.src = dot; picture.loading = 'eager'; });
    // A long paragraph can be larger than the name in the sky. The browser would take it for the largest thing of the first view, and the page for slow.
    copy.querySelectorAll('p:not(.links)').forEach(text => { if (text.textContent.length > 80) text.textContent = text.textContent.slice(0, 80); });
    // So can a heading with several lines. With a box for each word all its letters are drawn, and none of the boxes is large.
    copy.querySelectorAll('h2').forEach(heading => heading.replaceChildren(...heading.textContent.trim().split(/\s+/).flatMap(word => {
      const part = document.createElement('span');
      part.style.display = 'inline-block';
      part.textContent = word;
      return [part, ' '];
    })));
    copy.querySelectorAll('.rider').forEach(rider => {
      rider.hidden = false;
      rider.style.transform = 'translate(200px, 200px) rotate(0.3rad)';
      rider.style.setProperty('--lamp', 0.95); // as on the map. A lamp at full strength is drawn in another way and would prepare nothing
    });
    copy.querySelectorAll('[id]').forEach(part => part.removeAttribute('id'));
    box.replaceChildren(copy);
    // Letters are drawn in one way on a ground of their own and in another one above a moving picture.
    for (const ground of ['', 'none']) {
      box.style.background = ground;
      for (const part of [copy, ...copy.querySelectorAll('.stop, .small, .elsewhere, .about')]) {
        copy.style.translate = `0 ${part === copy ? 0 : -part.offsetTop}px`;
        await pause(50);
        if (isNeeded()) continue;
        box.replaceChildren();
        continue rehearsal;
      }
    }
  }
  box.remove();
}
