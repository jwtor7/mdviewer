#include <stddef.h>
#include <copyfile.h>

// The main process passes an identity-checked source and its private staging
// file as descriptors 3 and 4. No names are resolved in this process.
// Preserve Finder tags, quarantine and ACLs without replacing data or mtime.
int main(void) {
    return fcopyfile(3, 4, NULL, COPYFILE_ACL | COPYFILE_XATTR) == 0 ? 0 : 1;
}
