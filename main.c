#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define STATE_FILE    "budget_state.txt"
#define EXPENSES_FILE "expenses.csv"
#define MAX_EXPENSES  200
#define MAX_CAT       64
#define MAX_DESC      128

/* Represents one logged expense */
typedef struct {
    char category[MAX_CAT];
    char description[MAX_DESC];
    float amount;
} Expense;

/* Represents the saved monthly budget state */
typedef struct {
    float base_budget;
    float current_budget;
    int last_reset_month;
    int last_reset_year;
} BudgetState;

/* Global in-memory data */
static BudgetState state;
static Expense expenses[MAX_EXPENSES];
static int expense_count = 0;

/* --- Input & String Helpers --- */

/* Reads one line safely from stdin and removes trailing newline */
static int read_line(char *buf, int size) {
    if (fgets(buf, size, stdin) == NULL) {
        return 0;
    }
    buf[strcspn(buf, "\r\n")] = '\0';
    return 1;
}

/* Reads an integer safely; loops until valid */
static int read_int(const char *prompt, int *out) {
    char line[64];
    char extra;
    while (1) {
        printf("%s", prompt);
        if (!read_line(line, sizeof(line))) return 0;
        if (sscanf(line, "%d %c", out, &extra) == 1) return 1;
        printf("Invalid number. Try again.\n");
    }
}

/* Reads a float safely; enforces min value */
static int read_float(const char *prompt, float *out, float min_val, int allow_equal) {
    char line[64];
    char extra;
    while (1) {
        printf("%s", prompt);
        if (!read_line(line, sizeof(line))) return 0;
        if (sscanf(line, "%f %c", out, &extra) == 1) {
            if (allow_equal ? (*out >= min_val) : (*out > min_val)) return 1;
        }
        printf("Invalid amount. Try again.\n");
    }
}

/* Replaces commas with spaces so CSV columns stay aligned */
static void sanitize_csv_text(char *s) {
    for (int i = 0; s[i] != '\0'; i++) {
        if (s[i] == ',') s[i] = ' ';
    }
}

/* Case-insensitive string compare without <ctype.h> */
static int same_category(const char *a, const char *b) {
    int i = 0;
    while (a[i] != '\0' && b[i] != '\0') {
        char ca = (a[i] >= 'A' && a[i] <= 'Z') ? (char)(a[i] + 32) : a[i];
        char cb = (b[i] >= 'A' && b[i] <= 'Z') ? (char)(b[i] + 32) : b[i];
        if (ca != cb) return 0;
        i++;
    }
    return a[i] == b[i];
}

/* Gets today's day, month (1-12), and year using <time.h> */
static void get_today(int *day, int *month, int *year) {
    time_t now = time(NULL);
    struct tm *t = localtime(&now);
    *day   = t->tm_mday;
    *month = t->tm_mon + 1;
    *year  = t->tm_year + 1900;
}

static float get_total_expenses(void) {
    float total = 0.0f;
    for (int i = 0; i < expense_count; i++) {
        total += expenses[i].amount;
    }
    return total;
}

/* --- File Persistence (budget_state.txt & expenses.csv) --- */

static void save_budget(void) {
    FILE *fp = fopen(STATE_FILE, "w");
    if (fp == NULL) return;
    fprintf(fp, "base_budget=%.3f\n", state.base_budget);
    fprintf(fp, "current_budget=%.3f\n", state.current_budget);
    fprintf(fp, "last_reset_month=%d\n", state.last_reset_month);
    fprintf(fp, "last_reset_year=%d\n", state.last_reset_year);
    fclose(fp);
}

static void load_budget(void) {
    int d, m, y;
    get_today(&d, &m, &y);

    state.base_budget = 0.0f;
    state.current_budget = 0.0f;
    state.last_reset_month = m;
    state.last_reset_year = y;

    FILE *fp = fopen(STATE_FILE, "r");
    if (fp == NULL) {
        save_budget();
        return;
    }

    char line[128];
    while (fgets(line, sizeof(line), fp) != NULL) {
        sscanf(line, "base_budget=%f", &state.base_budget);
        sscanf(line, "current_budget=%f", &state.current_budget);
        sscanf(line, "last_reset_month=%d", &state.last_reset_month);
        sscanf(line, "last_reset_year=%d", &state.last_reset_year);
    }
    fclose(fp);
}

static void save_expenses(void) {
    FILE *fp = fopen(EXPENSES_FILE, "w");
    if (fp == NULL) return;
    fprintf(fp, "Category,Description,Amount\n");
    for (int i = 0; i < expense_count; i++) {
        fprintf(fp, "%s,%s,%.3f\n",
                expenses[i].category,
                expenses[i].description,
                expenses[i].amount);
    }
    fclose(fp);
}

static void load_expenses(void) {
    FILE *fp = fopen(EXPENSES_FILE, "r");
    if (fp == NULL) {
        save_expenses();
        return;
    }

    char line[256];
    expense_count = 0;
    while (fgets(line, sizeof(line), fp) != NULL && expense_count < MAX_EXPENSES) {
        if (strncmp(line, "Category,", 9) == 0) continue; /* skip header */

        Expense e;
        if (sscanf(line, " \"%63[^\"]\",\"%127[^\"]\",%f",
                   e.category, e.description, &e.amount) == 3 ||
            sscanf(line, " %63[^,],%127[^,],%f",
                   e.category, e.description, &e.amount) == 3) {
            expenses[expense_count++] = e;
        }
    }
    fclose(fp);
}

/* --- Automated Monthly Rollover (5th of the Month Rule) --- */

static void check_rollover(void) {
    int day, month, year;
    get_today(&day, &month, &year);

    int months_passed = (year * 12 + month) - (state.last_reset_year * 12 + state.last_reset_month);
    if ((months_passed == 1 && day >= 5) || months_passed >= 2) {
        float remaining = state.current_budget - get_total_expenses();
        state.current_budget = state.base_budget + remaining;
        expense_count = 0;
        state.last_reset_month = month;
        state.last_reset_year = year;

        save_expenses();
        save_budget();

        printf("\n*** MONTHLY ROLLOVER APPLIED (5th of Month Rule) ***\n");
        printf("Carried over: %.3f TND | New Budget: %.3f TND\n",
               remaining, state.current_budget);
    }
}

/* --- Menu Features --- */

static void show_dashboard(void) {
    float spent = get_total_expenses();
    float remaining = state.current_budget - spent;

    printf("\n============================================\n");
    printf("   MASROUFI - STUDENT BUDGET TRACKER (TND)  \n");
    printf("============================================\n");
    printf("  Starting Budget   : %.3f TND\n", state.current_budget);
    printf("  Total Expenses    : %.3f TND\n", spent);
    printf("  Remaining Balance : %.3f TND\n", remaining);
    printf("  Monthly Base      : %.3f TND (Reset %02d/%04d)\n",
           state.base_budget, state.last_reset_month, state.last_reset_year);
    printf("============================================\n");
}

static void set_base_budget(void) {
    float new_base = 0.0f;
    if (!read_float("Enter Monthly Base Budget (TND): ", &new_base, 0.0f, 1)) return;

    float old_base = state.base_budget;
    state.base_budget = new_base;
    if (expense_count == 0 && old_base == 0.0f) {
        state.current_budget += new_base;
    } else if (expense_count == 0 && state.current_budget == old_base) {
        state.current_budget = new_base;
    }
    save_budget();
    printf("Monthly Base Budget saved: %.3f TND\n", state.base_budget);
}

static void log_expense(void) {
    if (expense_count >= MAX_EXPENSES) {
        printf("Expense list is full.\n");
        return;
    }

    Expense e;
    if (!read_float("Amount (TND): ", &e.amount, 0.0f, 0)) return;

    do {
        printf("Category (e.g. Mekla, Transport, Fac): ");
        if (!read_line(e.category, MAX_CAT)) return;
    } while (e.category[0] == '\0');

    do {
        printf("Description: ");
        if (!read_line(e.description, MAX_DESC)) return;
    } while (e.description[0] == '\0');

    sanitize_csv_text(e.category);
    sanitize_csv_text(e.description);

    expenses[expense_count++] = e;
    save_expenses();
    printf("Logged: [%s] %s - %.3f TND\n", e.category, e.description, e.amount);
}

static void view_by_category(void) {
    if (expense_count == 0) {
        printf("\nNo expenses logged yet.\n");
        return;
    }

    int printed[MAX_EXPENSES] = {0};
    printf("\n+----------------+--------------------------+------------+\n");
    printf("| Category       | Description              | Amount TND |\n");
    printf("+----------------+--------------------------+------------+\n");

    float grand_total = 0.0f;
    for (int i = 0; i < expense_count; i++) {
        if (printed[i]) continue;

        float subtotal = 0.0f;
        for (int j = i; j < expense_count; j++) {
            if (!printed[j] && same_category(expenses[i].category, expenses[j].category)) {
                printed[j] = 1;
                printf("| %-14.14s | %-24.24s | %10.3f |\n",
                       expenses[j].category, expenses[j].description, expenses[j].amount);
                subtotal += expenses[j].amount;
            }
        }
        printf("| Subtotal %-5.5s | %-24.24s | %10.3f |\n",
               "", expenses[i].category, subtotal);
        printf("+----------------+--------------------------+------------+\n");
        grand_total += subtotal;
    }
    printf("| GRAND TOTAL                               | %10.3f |\n", grand_total);
    printf("+-------------------------------------------+------------+\n");
}

static void manual_reset(void) {
    char ans[16];
    float remaining = state.current_budget - get_total_expenses();
    float carried = (remaining > 0.0f) ? remaining : 0.0f;

    printf("Clear all expenses, reset Base to 0.000 TND, and carry %.3f TND? (y/n): ", carried);
    if (!read_line(ans, sizeof(ans))) return;

    if (ans[0] == 'y' || ans[0] == 'Y') {
        int d, m, y;
        get_today(&d, &m, &y);
        expense_count = 0;
        state.base_budget = 0.0f;
        state.current_budget = carried;
        state.last_reset_month = m;
        state.last_reset_year = y;
        save_expenses();
        save_budget();
        printf("Reset complete. Carried over: %.3f TND\n", state.current_budget);
    } else {
        printf("Reset cancelled.\n");
    }
}

static void hard_reset(void) {
    char ans[16];
    printf("HARD RESET: Clear ALL expenses and set Base & Starting Budget to 0.000 TND? (y/n): ");
    if (!read_line(ans, sizeof(ans))) return;

    if (ans[0] == 'y' || ans[0] == 'Y') {
        int d, m, y;
        get_today(&d, &m, &y);
        expense_count = 0;
        state.base_budget = 0.0f;
        state.current_budget = 0.0f;
        state.last_reset_month = m;
        state.last_reset_year = y;
        save_expenses();
        save_budget();
        printf("Hard reset complete. Everything is now 0.000 TND.\n");
    } else {
        printf("Hard reset cancelled.\n");
    }
}

int main(void) {
    load_budget();
    load_expenses();
    check_rollover();

    int choice = 0;
    while (1) {
        show_dashboard();
        printf("1. Set / Update Monthly Base Budget\n");
        printf("2. Log an Expense\n");
        printf("3. View Expenses by Category\n");
        printf("4. Manual Reset (with Carry-Over)\n");
        printf("5. Hard Reset (Reset Everything to 0.000 TND)\n");
        printf("6. Exit\n");

        if (!read_int("Choose (1-6): ", &choice)) break;

        if (choice == 1) set_base_budget();
        else if (choice == 2) log_expense();
        else if (choice == 3) view_by_category();
        else if (choice == 4) manual_reset();
        else if (choice == 5) hard_reset();
        else if (choice == 6) {
            save_budget();
            save_expenses();
            printf("Saved. Beslama!\n");
            break;
        } else {
            printf("Please enter a number from 1 to 6.\n");
        }
    }
    return 0;
}
