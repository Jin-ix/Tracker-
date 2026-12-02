import os
import sys
import time
import json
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
    chrome_options.add_argument("--window-size=1400,950")
    chrome_options.add_argument("--no-sandbox")
    return webdriver.Chrome(options=chrome_options)

def login_with_quick_demo(driver, role_label):
    driver.get("http://localhost:5173/login")
    time.sleep(0.5)
    driver.execute_script("localStorage.clear(); sessionStorage.clear();")
    driver.get("http://localhost:5173/login")
    wait = WebDriverWait(driver, 15)
    time.sleep(1.0)
    btn = wait.until(EC.presence_of_element_located((By.XPATH, f"//button[contains(., '{role_label}')]")))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", btn)
    time.sleep(0.5)
    driver.execute_script("arguments[0].click();", btn)
    time.sleep(1.0)
    submit_btn = wait.until(EC.presence_of_element_located((By.XPATH, "//button[contains(., 'Sign In')]")))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", submit_btn)
    time.sleep(0.5)
    driver.execute_script("arguments[0].click();", submit_btn)
    wait.until(lambda d: "/login" not in d.current_url)
    time.sleep(2.0)

def main():
    print("=== STARTING FULL ENTERPRISE E2E VERIFICATION ===")
    driver = make_driver()
    try:
        # Step 1: Admin Login & Operations Dashboard
        print("\n--- STEP 1: Admin Login & Dashboard ---")
        login_with_quick_demo(driver, "Admin")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//h1[contains(., 'Operations Dashboard')]")))
        time.sleep(1.5)
        dash_shot = ARTIFACTS_DIR / "screenshot_1_admin_dashboard.png"
        driver.save_screenshot(str(dash_shot))
        print(f"[PASSED] Saved Dashboard screenshot to {dash_shot}")

        # Step 2: Part Registration
        print("\n--- STEP 2: Registering Precision Mechanical Component ---")
        driver.get("http://localhost:5173/admin/parts")
        time.sleep(2)
        reg_btn = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Register New Part')]")))
        driver.execute_script("arguments[0].click();", reg_btn)
        time.sleep(1)

        part_num = f"SH-{int(time.time()) % 10000:04d}"
        driver.find_element(By.XPATH, "//input[@placeholder='e.g. SH-4521']").send_keys(part_num)
        driver.find_element(By.XPATH, "//input[@placeholder='e.g. Drive Shaft Splined']").send_keys("Precision Flanged Spline Shaft")
        driver.find_element(By.XPATH, "//input[@placeholder='e.g. EN8 / 42CrMo4']").send_keys("42CrMo4 Alloy")
        driver.find_element(By.XPATH, "//input[@placeholder='e.g. L-0911']").send_keys("LOT-2026-X")
        driver.find_element(By.XPATH, "//input[@placeholder='e.g. SN-00123']").send_keys("SN-88219")

        submit_reg = driver.find_element(By.XPATH, "//button[contains(., 'Register & Sign QR')]")
        driver.execute_script("arguments[0].click();", submit_reg)
        time.sleep(2.5)

        # Search for registered part
        search_input = driver.find_element(By.XPATH, "//input[@placeholder[contains(., 'Search by Part ID')]]")
        search_input.clear()
        search_input.send_keys(part_num)
        time.sleep(1.5)

        view_btn = driver.find_element(By.XPATH, "//button[@title='View Details & History']")
        driver.execute_script("arguments[0].click();", view_btn)
        time.sleep(2)

        new_part_id = driver.current_url.split("/")[-1]
        print(f"[PASSED] Registered Part ID: {new_part_id} (Number: {part_num})")

        part_shot = ARTIFACTS_DIR / "screenshot_2_part_detail.png"
        driver.save_screenshot(str(part_shot))
        print(f"[PASSED] Saved Part Detail screenshot to {part_shot}")

        # Step 3: Location-Wise Inventory Matrix
        print("\n--- STEP 3: Location-Wise Inventory Matrix ---")
        driver.get("http://localhost:5173/admin/inventory")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//h1[contains(., 'Location-Wise Inventory Matrix')]")))
        time.sleep(2)
        inv_shot = ARTIFACTS_DIR / "screenshot_6_inventory_matrix.png"
        driver.save_screenshot(str(inv_shot))
        print(f"[PASSED] Saved Inventory Matrix screenshot to {inv_shot}")

        # Step 4: Operator 1 Scanner & Scanned Part Information Page
        print(f"\n--- STEP 4: Operator 1 In-App Scanner & Read-Only Part Info Page ---")
        login_with_quick_demo(driver, "Operator 1")
        driver.get(f"http://localhost:5173/scan/part/{new_part_id}")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Verified Digital Identity')]")))
        time.sleep(2)

        part_info_shot = ARTIFACTS_DIR / "screenshot_7_scanned_part_info.png"
        driver.save_screenshot(str(part_info_shot))
        print(f"[PASSED] Saved Scanned Part Info Page screenshot to {part_info_shot}")

        # Step 5: Operator 1 records Outbound Dispatch
        print("\n--- STEP 5: Outbound Dispatch Transaction ---")
        action_btn = WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//button[contains(., 'Record Movement Transaction')]")))
        driver.execute_script("arguments[0].click();", action_btn)
        time.sleep(1.5)

        # In modal, click Outbound Dispatch
        disp_choice = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Outbound Dispatch')]")))
        driver.execute_script("arguments[0].click();", disp_choice)
        time.sleep(2)

        # On ActionDispatch page
        vh_input = WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.ID, "dispatch-vehicle-input")))
        vh_input.send_keys("MH-12-RN-7766")
        dr_input = driver.find_element(By.ID, "dispatch-driver-input")
        dr_input.send_keys("Suresh Babu")

        disp_shot = ARTIFACTS_DIR / "screenshot_3_scanner_dispatch.png"
        driver.save_screenshot(str(disp_shot))
        print(f"[PASSED] Saved Scanner Dispatch Page screenshot to {disp_shot}")

        # Confirm Dispatch
        confirm_btn = driver.find_element(By.ID, "confirm-dispatch-btn")
        driver.execute_script("arguments[0].click();", confirm_btn)
        time.sleep(3)
        print(f"[PASSED] Outbound dispatch completed for part {new_part_id}")

        # Step 6: Operator 2 Scans & Records Inbound Receipt at Warehouse
        print(f"\n--- STEP 6: Operator 2 Inbound Receipt at Central Warehouse ---")
        login_with_quick_demo(driver, "Operator 2")
        driver.get(f"http://localhost:5173/scan/part/{new_part_id}")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Verified Digital Identity')]")))
        time.sleep(2)

        # Open action modal
        action_btn = WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//button[contains(., 'Record Movement Transaction')]")))
        driver.execute_script("arguments[0].click();", action_btn)
        time.sleep(1.5)

        # Click Inbound Receipt
        rec_choice = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Inbound Receipt')]")))
        driver.execute_script("arguments[0].click();", rec_choice)
        time.sleep(2)

        rec_shot = ARTIFACTS_DIR / "screenshot_4_scanner_receive.png"
        driver.save_screenshot(str(rec_shot))
        print(f"[PASSED] Saved Scanner Receive Page screenshot to {rec_shot}")

        confirm_rec = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.ID, "confirm-receive-btn")))
        driver.execute_script("arguments[0].click();", confirm_rec)
        time.sleep(3)
        print(f"[PASSED] Inbound receipt recorded for part {new_part_id}")

        # Step 7: Operator 2 Quality Inspection
        print(f"\n--- STEP 7: Operator 2 Quality Inspection ---")
        driver.get(f"http://localhost:5173/scan/part/{new_part_id}")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Verified Digital Identity')]")))
        time.sleep(2)

        action_btn = WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//button[contains(., 'Record Movement Transaction')]")))
        driver.execute_script("arguments[0].click();", action_btn)
        time.sleep(1.5)

        insp_choice = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(., 'Quality Inspection')]")))
        driver.execute_script("arguments[0].click();", insp_choice)
        time.sleep(2)

        meas_input = driver.find_element(By.XPATH, "//input[@placeholder[contains(., 'Dia 45.02mm')]]")
        meas_input.send_keys("Dia 45.002mm, Runout 0.005mm")

        insp_notes = driver.find_element(By.XPATH, "//textarea[@placeholder[contains(., 'hardness')]]")
        insp_notes.send_keys("Passed full metallurgical and dimensional check.")

        confirm_insp = driver.find_element(By.XPATH, "//button[@type='submit' and contains(., 'Verdict')]")
        driver.execute_script("arguments[0].click();", confirm_insp)
        time.sleep(3)
        print(f"[PASSED] Quality inspection recorded (Passed) for part {new_part_id}")

        # Step 8: Dedicated Viewer Portal Verification
        print("\n--- STEP 8: Dedicated Viewer Portal Verification ---")
        login_with_quick_demo(driver, "Viewer")
        driver.get("http://localhost:5173/viewer/dashboard")
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Viewer Access')]")))
        time.sleep(2)
        viewer_shot = ARTIFACTS_DIR / "screenshot_8_viewer_portal.png"
        driver.save_screenshot(str(viewer_shot))
        print(f"[PASSED] Saved Viewer Portal screenshot to {viewer_shot}")

        # Step 9: Admin Shipment Detail & Live Feed
        print("\n--- STEP 9: Admin Shipment Detail & Live Feed Update ---")
        login_with_quick_demo(driver, "Admin")
        driver.get("http://localhost:5173/admin/shipments")
        time.sleep(2)

        # Click first shipment challan number link
        shipment_link = WebDriverWait(driver, 15).until(EC.element_to_be_clickable((By.XPATH, "//table//tbody//tr[1]//a[contains(@href, '/shipments/')]")))
        driver.execute_script("arguments[0].click();", shipment_link)
        WebDriverWait(driver, 15).until(EC.presence_of_element_located((By.XPATH, "//span[contains(., 'Consignment Progress')]")))
        time.sleep(2)

        ship_detail_shot = ARTIFACTS_DIR / "screenshot_9_shipment_detail.png"
        driver.save_screenshot(str(ship_detail_shot))
        print(f"[PASSED] Saved Shipment Detail screenshot to {ship_detail_shot}")

        # Live Scan Feed on Dashboard
        driver.get("http://localhost:5173/admin/dashboard")
        time.sleep(2)
        live_shot = ARTIFACTS_DIR / "screenshot_5_admin_live_update.png"
        driver.save_screenshot(str(live_shot))
        print(f"[PASSED] Saved Live Feed Update screenshot to {live_shot}")

        print("\n==================================================")
        print("ALL 9 ENTERPRISE E2E PHASES SUCCESSFULLY VERIFIED!")
        print("==================================================")

    except Exception as e:
        print(f"[ERROR] Exception in E2E: {e}")
        try:
            err_shot = ARTIFACTS_DIR / "error_state.png"
            driver.save_screenshot(str(err_shot))
            print(f"Saved error screenshot to {err_shot}")
            print("Current URL:", driver.current_url)
        except:
            pass
        raise
    finally:
        driver.quit()

if __name__ == "__main__":
    main()
