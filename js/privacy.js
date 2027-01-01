(function () {
  'use strict';

  const consent = window.MyProspectsConsent;
  const button = document.getElementById('browser-optout');
  const status = document.getElementById('browser-status');
  if (consent) {
    consent.subscribe(allowed => {
      if (button) button.disabled = !allowed;
      status.textContent = allowed ? '' : 'Analytics and visitor identification are off for this browser.';
    });
    if (button) {
      button.hidden = false;
      button.addEventListener('click', () => consent.setChoice('reject'));
    }
  } else {
    status.textContent = 'Browser preferences are unavailable. Reload the page to try again.';
  }

  const form = document.querySelector('.privacy form');
  if (!form) return;

  const email = form.elements.email;
  const submit = form.querySelector('button');
  const error = document.getElementById('email-error');
  const receipt = document.getElementById('receipt');
  const label = submit.textContent;

  email.addEventListener('input', () => {
    email.removeAttribute('aria-invalid');
    error.textContent = '';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = 'Submitting…';
    email.readOnly = true;
    error.textContent = '';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const result = await response.json();
      if (result.status === 'invalid') {
        email.setAttribute('aria-invalid', 'true');
        error.textContent = 'Enter a valid email address, such as you@example.com.';
        email.focus();
        return;
      }
      if (!response.ok || result.status !== 'received') throw new Error();
    } catch {
      error.textContent = 'We couldn’t confirm your request. Try again or email privacy@localsphere.com.';
      return;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
      email.readOnly = false;
    }

    form.reset();
    form.hidden = true;
    receipt.hidden = false;
    receipt.focus();
    consent?.setChoice('reject');
  });
}());
