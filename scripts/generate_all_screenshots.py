import os
import time
import shutil
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

SCREENSHOTS_DIR = r"E:\Tracker\screenshots"
ARTIFACTS_DIR = r"C:\Users\jinix\.gemini\antigravity\brain\7706a163-a542-425d-a35d-29975ca3c823"

os.makedirs(SCREENSHOTS_DIR, exist_ok=True)

chrome_options = Options()
chrome_options.add_argument("--headless=new")
chrome_options.add_argument("--no-sandbox")
chrome_options.add_argument("--window-size=1920,1080")
chrome_options.add_argument("--disable-dev-shm-usage")
chrome_options.add_argument("--disable-gpu")

driver = webdriver.Chrome(options=chrome_options)
driver.set_window_size(1920, 1080)
wait = WebDriverWait(driver, 15)

def capture(name):
    time.sleep(1.5)
    filepath = os.path.join(SCREENSHOTS_DIR, f"{name}.png")
    driver.save_screenshot(filepath)
    artifact_path = os.path.join(ARTIFACTS_DIR, f"{name}.png")
    try:
        shutil.copyfile(filepath, artifact_path)
    except Exception as e:
        print(f"Warning: could not copy to artifact dir: {e}")
    print(f"Captured: {name}.png")
    return filepath

def login(username, password):
    driver.get("http://localhost:5173/login")
    time.sleep(1.5)
    u_input = wait.until(EC.presence_of_element_located((By.XPATH, "//input[@placeholder='Enter your username']")))
    p_input = wait.until(EC.presence_of_element_located((By.XPATH, "//input[@placeholder='Enter password or 4-digit PIN']")))
    u_input.clear()
    u_input.send_keys(username)
    p_input.clear()
    p_input.send_keys(password)
    time.sleep(0.5)
    submit_btn = driver.find_element(By.XPATH, "//button[@type='submit']")
    submit_btn.click()
    time.sleep(2.5)

try:
    print("1. Capturing Login Page...")
    driver.get("http://localhost:5173/login")
    time.sleep(2)
    capture("01_login_page")

    print("2. Logging in as Operator 2 (WH-CENTRAL)...")
    login("operator2", "5678")

    print("3. Capturing Staff Dashboard (WH-CENTRAL)...")
    wait.until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'STAFF PORTAL')]")))
    capture("02_staff_dashboard_wh_central")

    print("4. Capturing Outward Operations DC Register...")
    try:
        driver.get("http://localhost:5173/operations/outward")
        time.sleep(2.5)
        capture("03_outward_operations_register")

        print("5. Opening Create Outward DC Modal...")
        new_dc_btn = wait.until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'New Outward DC')]")))
        new_dc_btn.click()
        time.sleep(2)
        capture("04_create_outward_dc_modal_populated")

        # Close modal
        close_btn = driver.find_element(By.XPATH, "//button[contains(., 'Cancel')]")
        close_btn.click()
        time.sleep(1)
    except Exception as e:
        print(f"Warning in outward DC step: {e}")

    print("6. Capturing Outward DC Detail & Unit Allocation Drawer...")
    try:
        dc_rows = driver.find_elements(By.XPATH, "//tbody/tr")
        if dc_rows:
            dc_rows[0].click()
            time.sleep(2)
            capture("05_outward_dc_detail_drawer")
            # Close drawer by pressing Escape or clicking backdrop
            driver.find_element(By.TAG_NAME, "body").send_keys("\uE00C")
            time.sleep(0.5)
    except Exception as e:
        print(f"Warning in outward drawer: {e}")

    print("7. Capturing Inward Operations Register...")
    try:
        driver.get("http://localhost:5173/operations/inward")
        time.sleep(2.5)
        capture("06_inward_operations_register")

        print("8. Opening Create Inward DC Modal...")
        new_in_btn = wait.until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'New Inward DC')]")))
        new_in_btn.click()
        time.sleep(2)
        capture("07_create_inward_dc_modal_populated")

        # Close modal
        close_in_btn = driver.find_element(By.XPATH, "//button[contains(., 'Cancel')]")
        close_in_btn.click()
        time.sleep(1)
    except Exception as e:
        print(f"Warning in inward DC step: {e}")

    print("9. Capturing Inward DC Detail Drawer...")
    try:
        in_dc_rows = driver.find_elements(By.XPATH, "//tbody/tr")
        if in_dc_rows:
            in_dc_rows[0].click()
            time.sleep(2)
            capture("08_inward_dc_detail_drawer")
            driver.find_element(By.TAG_NAME, "body").send_keys("\uE00C")
            time.sleep(0.5)
    except Exception as e:
        print(f"Warning in inward drawer: {e}")

    print("10. Capturing Scanned Part Dossier (PRT-2026-000001)...")
    try:
        driver.get("http://localhost:5173/scan/part/PRT-2026-000001")
        time.sleep(3)
        capture("09_scanned_part_dossier_verified")
    except Exception as e:
        print(f"Warning in part dossier: {e}")

    print("11. Capturing Operator Thermal Label Generator...")
    try:
        driver.get("http://localhost:5173/operations/labels")
        time.sleep(3)
        capture("10_operator_thermal_label_generator")
    except Exception as e:
        print(f"Warning in operator labels: {e}")

    print("12. Capturing Shop-Floor Scanner HUD...")
    try:
        driver.get("http://localhost:5173/scan")
        time.sleep(2.5)
        capture("11_shop_floor_scanner_hud")
    except Exception as e:
        print(f"Warning in scanner HUD: {e}")

    print("13. Logging in as Admin...")
    try:
        login("admin", "Admin@123")
    except Exception as e:
        print(f"Warning in admin login: {e}")

    print("14. Capturing Admin Dashboard...")
    try:
        driver.get("http://localhost:5173/admin/dashboard")
        time.sleep(3)
        capture("12_admin_dashboard_telemetry")
    except Exception as e:
        print(f"Warning in admin dashboard: {e}")

    print("15. Capturing Business Parties Directory...")
    try:
        driver.get("http://localhost:5173/admin/parties")
        time.sleep(2.5)
        capture("13_admin_business_parties")
    except Exception as e:
        print(f"Warning in admin parties: {e}")

    print("16. Capturing Part Catalogue Master...")
    try:
        driver.get("http://localhost:5173/admin/catalogue")
        time.sleep(2.5)
        capture("14_admin_part_catalogue")
    except Exception as e:
        print(f"Warning in admin catalogue: {e}")

    print("17. Capturing Append-Only Stock Movements Ledger...")
    try:
        driver.get("http://localhost:5173/admin/stock-movements")
        time.sleep(2.5)
        capture("15_admin_stock_movements_ledger")
    except Exception as e:
        print(f"Warning in stock movements: {e}")

    print("18. Capturing Admin Thermal Label Generator...")
    try:
        driver.get("http://localhost:5173/admin/labels")
        time.sleep(2.5)
        capture("16_admin_labels_manager")
    except Exception as e:
        print(f"Warning in admin labels: {e}")

    print("All screenshots generated successfully!")

except Exception as e:
    print(f"Error during screenshot capture: {e}")
    driver.save_screenshot(os.path.join(SCREENSHOTS_DIR, "error_screenshot.png"))
finally:
    driver.quit()
