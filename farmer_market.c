/* Local Farmer Market Information System */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

#define MAX 100
#define LEN 80
#define NM 3
#define DATA "market_data.txt"

typedef struct { char name[LEN], address[LEN], days[LEN], hours[LEN]; } Market;
typedef struct { char name[LEN], address[LEN], sells[LEN]; int market; } Farmer;
typedef struct { char name[LEN], unit[LEN], farmer[LEN]; double price, qty; } Produce;

Market markets[NM] = {
    {"Riverside Market", "12 River Road", "Saturday", "7 am to 12 pm"},
    {"Town Square Market", "Main Street plaza", "Wednesday, Sunday", "8 am to 1 pm"},
    {"Hillview Evening Market", "Hill Avenue", "Friday", "4 pm to 8 pm"}};
Farmer farmers[MAX] = {
    {"Green Acre Farm", "4 Orchard Lane", "Vegetables", 0},
    {"Sunny Orchard", "27 Valley Road", "Fruit and juice", 1},
    {"Meadow Dairy", "9 Creek Street", "Dairy and eggs", 2}};
Produce items[MAX] = {
    {"Spinach", "bunch", "Green Acre Farm", 2.00, 30},
    {"Apples", "lb", "Sunny Orchard", 2.25, 80},
    {"Eggs", "dozen", "Meadow Dairy", 4.50, 40}};
int nf = 3, ni = 3;

/* ---------- input ---------- */
void readText(const char *prompt, char *out) {
    char buf[256], *p;
    for (;;) {
        printf("%s: ", prompt);
        if (!fgets(buf, sizeof buf, stdin)) exit(0);
        buf[strcspn(buf, "\r\n")] = '\0';
        for (p = buf; *p; p++) if (*p == '|') *p = '/';
        if (buf[0]) break;
    }
    snprintf(out, LEN, "%.*s", LEN - 1, buf);
}

double readNumber(const char *prompt, double min, double max) {
    char buf[LEN], *end;
    for (;;) {
        double v;
        readText(prompt, buf);
        v = strtod(buf, &end);
        if (end != buf && *end == '\0' && v >= min && v <= max) return v;
        printf("Enter a number from %g to %g.\n", min, max);
    }
}

int readChoice(const char *prompt, int min, int max) {
    for (;;) {
        double v = readNumber(prompt, min, max);
        if (v == (int)v) return (int)v;
        printf("Enter a whole number.\n");
    }
}

/* case-insensitive "contains" */
int contains(const char *text, const char *key) {
    size_t i, j;
    for (i = 0; text[i]; i++) {
        for (j = 0; key[j] && tolower((unsigned char)text[i + j]) == tolower((unsigned char)key[j]); j++);
        if (!key[j]) return 1;
    }
    return 0;
}

/* ---------- file storage ---------- */
void save(void) {
    int i;
    FILE *f = fopen(DATA, "w");
    if (!f) { printf("Could not save data.\n"); return; }
    for (i = 0; i < NM; i++) fprintf(f, "M|%s\n", markets[i].address);
    for (i = 0; i < nf; i++)
        fprintf(f, "F|%s|%s|%s|%d\n", farmers[i].name, farmers[i].address, farmers[i].sells, farmers[i].market);
    for (i = 0; i < ni; i++)
        fprintf(f, "P|%s|%s|%s|%.2f|%.2f\n", items[i].name, items[i].unit, items[i].farmer, items[i].price, items[i].qty);
    fclose(f);
}

void load(void) {
    char line[512], *a[6];
    int n, m = 0;
    FILE *f = fopen(DATA, "r");
    if (!f) return;                      /* first run: keep sample data */
    nf = ni = 0;
    while (fgets(line, sizeof line, f)) {
        line[strcspn(line, "\r\n")] = '\0';
        for (n = 0, a[0] = strtok(line, "|"); a[n] && n < 5; ) a[++n] = strtok(NULL, "|");
        if (a[n]) n++;
        if (n == 2 && *a[0] == 'M' && m < NM) snprintf(markets[m++].address, LEN, "%s", a[1]);
        else if (n == 5 && *a[0] == 'F' && nf < MAX) {
            Farmer *x = &farmers[nf++];
            snprintf(x->name, LEN, "%s", a[1]);
            snprintf(x->address, LEN, "%s", a[2]);
            snprintf(x->sells, LEN, "%s", a[3]);
            x->market = atoi(a[4]);
            if (x->market < 0 || x->market >= NM) x->market = 0;
        } else if (n == 6 && *a[0] == 'P' && ni < MAX) {
            Produce *p = &items[ni++];
            snprintf(p->name, LEN, "%s", a[1]);
            snprintf(p->unit, LEN, "%s", a[2]);
            snprintf(p->farmer, LEN, "%s", a[3]);
            p->price = atof(a[4]);
            p->qty = atof(a[5]);
        }
    }
    fclose(f);
}

/* ---------- display ---------- */
void showMarkets(void) {
    int i;
    for (i = 0; i < NM; i++)
        printf("\n%d. %s\n   Address: %s\n   Open: %s, %s\n", i + 1, markets[i].name,
               markets[i].address, markets[i].days, markets[i].hours);
}

void showProduce(const char *key) {
    int i, found = 0;
    printf("\n%-4s %-18s %-16s %-10s %s\n", "No.", "Produce", "Price", "Quantity", "Farmer");
    for (i = 0; i < ni; i++)
        if (contains(items[i].name, key) || contains(items[i].farmer, key)) {
            char price[120];
            snprintf(price, sizeof price, "$%.2f/%s", items[i].price, items[i].unit);
            printf("%-4d %-18s %-16s %-10g %s\n", i + 1, items[i].name, price, items[i].qty, items[i].farmer);
            found = 1;
        }
    if (!found) printf("No produce found.\n");
}

void showFarmers(void) {
    int i;
    if (!nf) printf("No farmers yet.\n");
    for (i = 0; i < nf; i++)
        printf("\n%d. %s\n   Address: %s\n   Sells: %s\n   Market: %s\n", i + 1, farmers[i].name,
               farmers[i].address, farmers[i].sells, markets[farmers[i].market].name);
}

/* ---------- seller actions ---------- */
void addProduce(void) {
    Produce p;
    if (!nf || ni >= MAX) { printf(nf ? "List is full.\n" : "Add a farmer first.\n"); return; }
    showFarmers();
    strcpy(p.farmer, farmers[readChoice("Farmer number", 1, nf) - 1].name);
    readText("Produce name", p.name);
    readText("Unit (lb, dozen...)", p.unit);
    p.price = readNumber("Price in dollars", 0.01, 100000);
    p.qty = readNumber("Quantity available", 0, 1000000);
    items[ni++] = p;
    save();
    printf("Produce added.\n");
}

void removeProduce(void) {
    int i;
    showProduce("");
    if (!ni) return;
    i = readChoice("Number to remove (0 to cancel)", 0, ni) - 1;
    if (i < 0) return;
    for (ni--; i < ni; i++) items[i] = items[i + 1];
    save();
    printf("Removed.\n");
}

/* add a new farmer (at == nf) or edit an existing one */
void editFarmer(int at) {
    Farmer x;
    int i;
    if (at >= MAX) { printf("List is full.\n"); return; }
    readText("Farm or farmer name", x.name);
    for (i = 0; i < nf; i++)
        if (i != at && strcmp(farmers[i].name, x.name) == 0) { printf("That name already exists.\n"); return; }
    readText("Address", x.address);
    readText("What they sell", x.sells);
    showMarkets();
    x.market = readChoice("Market number", 1, NM) - 1;
    if (at == nf) nf++;
    else
        for (i = 0; i < ni; i++)
            if (strcmp(items[i].farmer, farmers[at].name) == 0) strcpy(items[i].farmer, x.name);
    farmers[at] = x;
    save();
    printf("Farmer saved.\n");
}

void removeFarmer(void) {
    int i, j, k;
    showFarmers();
    if (!nf) return;
    k = readChoice("Farmer to remove with their produce (0 to cancel)", 0, nf) - 1;
    if (k < 0) return;
    for (i = j = 0; i < ni; i++)
        if (strcmp(items[i].farmer, farmers[k].name) != 0) items[j++] = items[i];
    ni = j;
    for (nf--; k < nf; k++) farmers[k] = farmers[k + 1];
    save();
    printf("Removed.\n");
}

/* ---------- menus ---------- */
void buyerMenu(void) {
    int c;
    char key[LEN];
    do {
        printf("\n--- BUYER ---\n1. Markets\n2. Produce and prices\n3. Search produce\n4. Farmers\n0. Back\n");
        c = readChoice("Choice", 0, 4);
        if (c == 1) showMarkets();
        else if (c == 2) showProduce("");
        else if (c == 3) { readText("Produce or farmer", key); showProduce(key); }
        else if (c == 4) showFarmers();
    } while (c);
}

void sellerMenu(void) {
    int c, i;
    do {
        printf("\n--- SELLER ---\n1. Add produce\n2. Remove produce\n3. Add farmer\n4. Edit farmer\n"
               "5. Remove farmer\n6. Edit market address\n0. Back\n");
        c = readChoice("Choice", 0, 6);
        if (c == 1) addProduce();
        else if (c == 2) removeProduce();
        else if (c == 3) editFarmer(nf);
        else if (c == 4) {
            showFarmers();
            if (nf && (i = readChoice("Farmer to edit (0 to cancel)", 0, nf))) editFarmer(i - 1);
        } else if (c == 5) removeFarmer();
        else if (c == 6) {
            showMarkets();
            i = readChoice("Market number", 1, NM) - 1;
            readText("New address", markets[i].address);
            save();
            printf("Address updated.\n");
        }
    } while (c);
}

int main(void) {
    int c;
    load();
    do {
        printf("\n=== Local Farmer Market Information System ===\n1. Buyer\n2. Seller\n0. Exit\n");
        c = readChoice("Choice", 0, 2);
        if (c == 1) buyerMenu();
        else if (c == 2) sellerMenu();
    } while (c);
    return 0;
}
