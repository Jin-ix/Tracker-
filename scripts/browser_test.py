import os
import time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

ARTIFACTS_DIR = Path(r"C:\Users\jinix\.gemini\antigravity\brain\7706a163-a542-425d-a35d-29975ca3c823")
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

def make_driver():
    chrome_options = Options()
    chrome_options.add_argument("--headless=new")
    chrome_options.add_argument("--disable-gpu")
    chrome_options.add_argument("--window-size=1280,900")
    chrome_options.add_argument("--no-sandbox")
    return webdriver.Chrome(options=chrome_options)

def login_with_quick_demo(driver, role_label):
    wait = WebDriverWait(driver, 15)
    driver.get("http://localhost:5173/login")
    time.sleep(1.0)
    btn = wait.until(EC.element_to_be_clickable((By.XPATH, f"//button[contains(., '{role_label}')]")))
    btn.click()
    time.sleep(1.0)
    submit_btn = wait.until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Sign In')]")))
    submit_btn.click()
    wait.until(lambda d: "/login" not in d.current_url)
    time.sleep(2.0)

try:
    # -------------------------------------------------------------
    # [1/5] Admin Login & Dashboard
    # -------------------------------------------------------------
    print("[1/5] Admin Login & Dashboard...")
    d1 = make_driver()
    login_with_quick_demo(d1, "Admin")
    WebDriverWait(d1, 15).until(EC.presence_of_element_located((By.XPATH, "//h1[contains(., 'Operations Dashboard')]")))
    time.sleep(1.5)

    dash_shot = ARTIFACTS_DIR / "screenshot_1_admin_dashboard.png"
    d1.save_screenshot(str(dash_shot))
    print(f"[OK] Saved Step 1 screenshot: {dash_shot}")

    # -------------------------------------------------------------
    # [2/5] Register New Part & View Part Detail
    # -------------------------------------------------------------
    print("[2/5] Registering new part SH-9901...")
    d1.get("http://localhost:5173/admin/parts")
    time.sleep(2)

    reg_btn = WebDriverWait(d1, 15).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Register New Part')]")))
    reg_btn.click()
    time.sleep(1)

    d1.find_element(By.XPATH, "//input[@placeholder='e.g. SH-4521']").send_keys("SH-9901")
    d1.find_element(By.XPATH, "//input[@placeholder='e.g. Drive Shaft Splined']").send_keys("High-Tensile Transmission Shaft")
    d1.find_element(By.XPATH, "//input[@placeholder='e.g. EN8 / 42CrMo4']").send_keys("42CrMo4 Alloy")
    d1.find_element(By.XPATH, "//input[@placeholder='e.g. L-0911']").send_keys("L-BATCH99")
    d1.find_element(By.XPATH, "//input[@placeholder='e.g. SN-00123']").send_keys("SN-99001")

    submit_reg = d1.find_element(By.XPATH, "//button[contains(., 'Register & Sign QR')]")
    submit_reg.click()
    time.sleep(2.5)

    search_input = d1.find_element(By.XPATH, "//input[@placeholder[contains(., 'Search by Part ID')]]")
    search_input.clear()
    search_input.send_keys("SH-9901")
    time.sleep(1.5)

    view_btn = d1.find_element(By.XPATH, "//button[@title='View Details & History']")
    view_btn.click()
    time.sleep(2)

    part_shot = ARTIFACTS_DIR / "screenshot_2_part_detail.png"
    d1.save_screenshot(str(part_shot))
    print(f"[OK] Saved Step 2 screenshot: {part_shot}")

    current_url = d1.current_url
    new_part_id = current_url.split("/")[-1]
    print(f"Registered Part ID: {new_part_id}")
    d1.quit()

    # -------------------------------------------------------------
    # [3/5] Operator 1 Login & Dispatch
    # -------------------------------------------------------------
    print(f"[3/5] Operator 1 Login & Dispatch part {new_part_id}...")
    d2 = make_driver()
    login_with_quick_demo(d2, "Operator 1")

    wait2 = WebDriverWait(d2, 15)
    wait2.until(EC.presence_of_element_located((By.ID, "manual-id-input")))
    time.sleep(1)
    d2.execute_script(f"""
        document.getElementById('manual-id-input').value = '{new_part_id}';
        document.getElementById('manual-lookup-btn').click();
    """)
    time.sleep(2.5)

    wait2.until(EC.element_to_be_clickable((By.ID, "btn-goto-dispatch")))
    d2.execute_script("document.getElementById('btn-goto-dispatch').click();")
    time.sleep(2)

    vh_input = wait2.until(EC.presence_of_element_located((By.ID, "dispatch-vehicle-input")))
    vh_input.send_keys("MH-12-RN-9988")

    dr_input = wait2.until(EC.presence_of_element_located((By.ID, "dispatch-driver-input")))
    dr_input.send_keys("Sunil Kumar")
    time.sleep(1)

    disp_shot = ARTIFACTS_DIR / "screenshot_3_scanner_dispatch.png"
    d2.save_screenshot(str(disp_shot))
    print(f"[OK] Saved Step 3 screenshot: {disp_shot}")

    confirm_disp = wait2.until(EC.element_to_be_clickable((By.ID, "confirm-dispatch-btn")))
    d2.execute_script("document.getElementById('confirm-dispatch-btn').click();")
    time.sleep(3)
    d2.quit()

    # -------------------------------------------------------------
    # [4/5] Operator 2 Login & Receive
    # -------------------------------------------------------------
    print(f"[4/5] Operator 2 Login & Receive part {new_part_id}...")
    d3 = make_driver()
    login_with_quick_demo(d3, "Operator 2")

    wait3 = WebDriverWait(d3, 15)
    wait3.until(EC.presence_of_element_located((By.ID, "manual-id-input")))
    time.sleep(1)
    d3.execute_script(f"""
        document.getElementById('manual-id-input').value = '{new_part_id}';
        document.getElementById('manual-lookup-btn').click();
    """)
    time.sleep(2.5)

    wait3.until(EC.element_to_be_clickable((By.ID, "btn-goto-receive")))
    d3.execute_script("document.getElementById('btn-goto-receive').click();")
    time.sleep(2)

    rec_shot = ARTIFACTS_DIR / "screenshot_4_scanner_receive.png"
    d3.save_screenshot(str(rec_shot))
    print(f"[OK] Saved Step 4 screenshot: {rec_shot}")

    confirm_rec = wait3.until(EC.element_to_be_clickable((By.ID, "confirm-receive-btn")))
    d3.execute_script("document.getElementById('confirm-receive-btn').click();")
    time.sleep(3)
    d3.quit()

    # -------------------------------------------------------------
    # [5/5] Admin Login & Live Scan Feed Update
    # -------------------------------------------------------------
    print("[5/5] Admin Live Scan Feed Verification...")
    d4 = make_driver()
    login_with_quick_demo(d4, "Admin")
    d4.get("http://localhost:5173/admin/dashboard")
    time.sleep(3)

    live_shot = ARTIFACTS_DIR / "screenshot_5_admin_live_update.png"
    d4.save_screenshot(str(live_shot))
    print(f"[OK] Saved Step 5 screenshot: {live_shot}")
    d4.quit()

    print("\nSUCCESS: All 5 End-to-End browser walkthrough steps completed and screenshots captured!")

except Exception as e:
    print(f"FAILED with error: {e}")
    raise
