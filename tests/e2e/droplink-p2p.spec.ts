import { expect, test } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test.describe('DropLink E2E & Real Browser WebRTC Transfer', () => {
  test('landing page loads cleanly with no horizontal overflow and accessible CTAs', async ({
    page,
  }) => {
    await page.goto('/#/');
    await expect(
      page.getByRole('heading', { name: /Kirim file langsung antar perangkat\./i }),
    ).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    await page.getByRole('button', { name: /^Create Pairing$/i }).click();
    await expect(page).toHaveURL(/#\/send/);
  });

  test('pairs with 1-step invitation URL and supports bidirectional P2P transfer over local PC signaling', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(60_000);
    test.skip(testInfo.project.name !== 'chromium', 'Dual-browser WebRTC run on desktop Chromium');

    const laptopContext = await browser.newContext({ acceptDownloads: true });
    const phoneContext = await browser.newContext({ acceptDownloads: true });
    const laptopPage = await laptopContext.newPage();
    const phonePage = await phoneContext.newPage();

    try {
      // 1. Laptop opens Create Pairing and automatically creates QR + invitation URL
      await laptopPage.goto('/#/send');
      const linkBox = laptopPage.locator('div.select-all');
      await expect(linkBox).toBeVisible({ timeout: 15_000 });
      const inviteUrl = (await linkBox.textContent())?.trim() ?? '';
      expect(inviteUrl).toContain('#/join/');

      const hashPart = inviteUrl.slice(inviteUrl.indexOf('#/join/'));

      // 2. Phone opens #/join/<secret> (from QR scan) and auto-connects without Step B Answer
      await phonePage.goto(`/${hashPart}`);

      await expect(laptopPage.getByText('Connected', { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(phonePage.getByText('Connected', { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // 3. Phone sends file -> Laptop receives & verifies SHA-256
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'droplink-bidi-'));
      const phoneFilePath = path.join(tmpDir, 'from-phone.bin');
      const payloadBytes = crypto.randomBytes(64 * 1024);
      const expectedSha256 = crypto.createHash('sha256').update(payloadBytes).digest('hex');
      await fs.writeFile(phoneFilePath, payloadBytes);

      await phonePage
        .locator('input[type="file"][aria-label="Pilih file untuk dikirim"]')
        .setInputFiles(phoneFilePath);

      await expect(laptopPage.getByText('from-phone.bin')).toBeVisible({ timeout: 10_000 });
      await laptopPage.getByRole('button', { name: /^Accept$/i }).click();

      await expect(laptopPage.getByText(/Verified \(SHA-256\)/i).first()).toBeVisible({
        timeout: 20_000,
      });

      const [download] = await Promise.all([
        laptopPage.waitForEvent('download'),
        laptopPage.getByRole('link', { name: /Download File/i }).click(),
      ]);
      const downloadedPath = await download.path();
      const downloadedBytes = await fs.readFile(downloadedPath!);
      expect(crypto.createHash('sha256').update(downloadedBytes).digest('hex')).toBe(
        expectedSha256,
      );

      await fs.rm(tmpDir, { recursive: true, force: true });
    } finally {
      await laptopContext.close();
      await phoneContext.close();
    }
  });

  test('transfers a real file over live Chromium WebRTC DataChannel via Manual Pairing and matches SHA-256', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(60_000);
    // Run this real dual-peer WebRTC test on desktop project
    test.skip(testInfo.project.name !== 'chromium', 'Dual-browser WebRTC run on desktop Chromium');

    const senderContext = await browser.newContext();
    const receiverContext = await browser.newContext({ acceptDownloads: true });
    const senderPage = await senderContext.newPage();
    const receiverPage = await receiverContext.newPage();

    try {
      await senderPage.goto('/#/manual');
      await receiverPage.goto('/#/manual');

      // 1. Sender creates Offer (waits for real ICE gathering)
      await senderPage.getByRole('button', { name: /Buat Offer/i }).click();
      const offerTextarea = senderPage.getByLabel('Teks Offer JSON');
      await expect(offerTextarea).toBeVisible({ timeout: 15_000 });
      const offerJson = await offerTextarea.inputValue();
      expect(offerJson).toContain('droplink-manual/1');

      // 2. Receiver switches to Receiver tab, pastes Offer, creates Answer
      await receiverPage.getByRole('tab', { name: /Perangkat Penerima/i }).click();
      await receiverPage.getByPlaceholder(/Tempel JSON Offer/i).fill(offerJson);
      await receiverPage.getByRole('button', { name: /Buat Answer/i }).click();

      const answerTextarea = receiverPage.getByLabel('Teks Answer JSON');
      await expect(answerTextarea).toBeVisible({ timeout: 15_000 });
      const answerJson = await answerTextarea.inputValue();
      expect(answerJson).toContain('droplink-manual/1');

      // 3. Sender pastes Answer and connects real RTCPeerConnection + RTCDataChannel
      await senderPage.getByPlaceholder(/Tempel JSON Answer/i).fill(answerJson);
      await senderPage.getByRole('button', { name: /Hubungkan Sekarang/i }).click();

      // Both browsers must reach genuine Connected state (DataChannel open)
      await expect(senderPage.getByText('Connected', { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(receiverPage.getByText('Connected', { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // 4. Sender creates a 256 KB binary file and sends it over DataChannel
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'droplink-e2e-'));
      const sourcePath = path.join(tmpDir, 'payload-256kb.bin');
      const payloadBytes = crypto.randomBytes(256 * 1024);
      const expectedSha256 = crypto.createHash('sha256').update(payloadBytes).digest('hex');
      await fs.writeFile(sourcePath, payloadBytes);

      const fileInput = senderPage.locator('input[type="file"][aria-label="Pilih file untuk dikirim"]');
      await fileInput.setInputFiles(sourcePath);

      // 5. Receiver sees FILE_OFFER and explicitly clicks Accept
      await expect(receiverPage.getByText('payload-256kb.bin')).toBeVisible({ timeout: 10_000 });
      await receiverPage.getByRole('button', { name: /^Accept$/i }).click();

      // 6. Both sides show Verified (SHA-256)
      await expect(receiverPage.getByText(/Verified \(SHA-256\)/i).first()).toBeVisible({
        timeout: 25_000,
      });
      await expect(senderPage.getByText(/Verified \(SHA-256\)/i).first()).toBeVisible({
        timeout: 25_000,
      });

      // 7. Receiver downloads file and verifies exact SHA-256 match on disk
      const [download] = await Promise.all([
        receiverPage.waitForEvent('download'),
        receiverPage.getByRole('link', { name: /Download File/i }).click(),
      ]);
      const downloadedPath = await download.path();
      expect(downloadedPath).toBeTruthy();
      const downloadedBytes = await fs.readFile(downloadedPath!);
      const actualSha256 = crypto.createHash('sha256').update(downloadedBytes).digest('hex');

      expect(actualSha256).toBe(expectedSha256);
      expect(downloadedBytes.byteLength).toBe(payloadBytes.byteLength);

      await fs.rm(tmpDir, { recursive: true, force: true });
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });
});
