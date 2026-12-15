export default async (page, shot) => {
  await page.waitForTimeout(3000); await shot('20_title_a');
  await page.waitForTimeout(8000); await shot('20_title_b');
};
