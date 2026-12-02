from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options
import time

opts = Options()
opts.add_argument('--headless=new')
opts.add_argument('--window-size=1280,900')
driver = webdriver.Chrome(options=opts)

try:
    driver.get('http://localhost:5173/login')
    time.sleep(1)
    driver.find_element(By.XPATH, "//button[contains(., 'Operator 1')]").click()
    time.sleep(0.5)
    driver.find_element(By.XPATH, "//button[contains(., 'Sign In')]").click()
    time.sleep(2)
    print('Current URL after login:', driver.current_url)

    driver.execute_script("""
        document.getElementById('manual-id-input').value = 'PRT-2026-000034';
        document.getElementById('manual-lookup-btn').click();
    """)
    time.sleep(2)
    print('Current URL after lookup:', driver.current_url)
    print('Body text:', repr(driver.find_element(By.TAG_NAME, 'body').text[:300]))
    for entry in driver.get_log('browser'):
        print('Browser log:', entry)
finally:
    driver.quit()
