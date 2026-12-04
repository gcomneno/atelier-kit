import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

test('Happy DOM defaults do not fetch iframe, stylesheet or style preload resources', { timeout: 3000 }, async () => {
  /** @type {string[]} */
  const requests = [];
  const window = new Window({ url: 'https://atelier.test/', settings: {
    fetch: { interceptor: { beforeAsyncRequest: async ({ request, window }) => {
      requests.push(request.url);
      return new window.Response('<p>intercepted</p>');
    } } }
  } });
  try {
    assert.equal(window.happyDOM.settings.enableIframePageLoading, false);
    assert.equal(window.happyDOM.settings.enableCSSFileLoading, false);
    // The interceptor prevents any network access even if a default regresses.
    window.document.body.innerHTML = '<iframe src="/frame"></iframe><link rel="stylesheet" href="/style.css"><link rel="preload" as="style" href="/preload.css">';
    await window.happyDOM.waitUntilComplete();
    assert.deepEqual(requests, []);
    assert.equal(window.document.styleSheets.length, 0);
    // Positive control proves the request sentinel observes the resource loader.
    window.happyDOM.settings.enableCSSFileLoading = true;
    const link = window.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/enabled.css';
    window.document.head.append(link);
    await window.happyDOM.waitUntilComplete();
    assert.deepEqual(requests, ['https://atelier.test/enabled.css']);
  } finally { await window.happyDOM.close(); }
});

test('Happy DOM cookies respect host-only, parent-domain and label boundaries', async () => {
  const window = new Window({ url: 'https://studio.atelier.test/' });
  try {
    window.document.cookie = 'host=local; Path=/';
    window.document.cookie = 'shared=yes; Domain=atelier.test; Path=/';
    window.document.cookie = 'foreign=no; Domain=other.test; Path=/';
    window.document.cookie = 'suffix=no; Domain=lier.test; Path=/';
    assert.equal(window.document.cookie, 'host=local; shared=yes');
    window.happyDOM.setURL('https://visitor.atelier.test/');
    assert.equal(window.document.cookie, 'shared=yes');
    window.happyDOM.setURL('https://notatelier.test/');
    assert.equal(window.document.cookie, '');
    window.happyDOM.setURL('https://other.test/');
    assert.equal(window.document.cookie, '');
    window.happyDOM.setURL('https://studio.atelier.test/');
    assert.equal(window.document.cookie, 'host=local; shared=yes');
  } finally { await window.happyDOM.close(); }
});
