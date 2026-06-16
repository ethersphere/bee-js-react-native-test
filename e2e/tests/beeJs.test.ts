import { by, device, element, expect, waitFor } from 'detox';

describe('bee-js React Native compatibility', () => {
  beforeAll(async () => {
    await device.launchApp({ newInstance: true });
  });

  it('completes all tests', async () => {
    await waitFor(element(by.id('status')))
      .toHaveText('done')
      .withTimeout(60000);
  });

  it('passes every test case', async () => {
    await expect(element(by.id('summary'))).toBeVisible();
    await expect(element(by.id('summary'))).toHaveText('3 passed, 0 failed');
  });
});
