from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
import time

opts = Options()
opts.add_argument('--headless=new')
driver = webdriver.Chrome(options=opts)
try:
    driver.get('http://localhost:5173/login')
    time.sleep(1)
    btn = driver.find_element(By.XPATH, "//button[contains(., 'Operator 2')]")
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", btn)
    time.sleep(0.5)
    driver.execute_script("arguments[0].click();", btn)
    time.sleep(0.5)
    u = driver.find_element(By.XPATH, "//input[@placeholder='Enter your username']").get_attribute('value')
    p = driver.find_element(By.XPATH, "//input[@placeholder='Enter password or 4-digit PIN']").get_attribute('value')
    print('Filled:', u, p)
    submit = driver.find_element(By.XPATH, "//button[contains(., 'Sign In')]")
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", submit)
    time.sleep(0.5)
    driver.execute_script("arguments[0].click();", submit)
    time.sleep(3)
    print('Current URL after submit:', driver.current_url)
    try:
        err = driver.find_element(By.XPATH, "//div[contains(@class, 'bg-red')]").text
        print('Error element on page:', err)
    except Exception:
        print('No error element on page')
finally:
    driver.quit()
